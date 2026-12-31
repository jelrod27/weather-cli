import { Command } from 'commander';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAll } from '../../src/commands/index.js';
import http from '../../src/api/http.js';
import { setDefaultLocation, loadConfig, saveConfig } from '../../src/config.js';
import { clearCache, loadCache, saveCache } from '../../src/cache.js';

vi.mock('../../src/api/http.js', () => ({ default: { get: vi.fn() } }));
const cleanup = await vi.hoisted(async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'weather-brief-'));
  vi.stubEnv('XDG_CACHE_HOME', dir);
  vi.stubEnv('XDG_CONFIG_HOME', dir);
  return () => rm(dir, { recursive: true, force: true });
});

// Tuesday in California. 4 PM and later fall on Wednesday in UTC.
const hour = (h) => Date.UTC(2026, 11, 29, h + 8) / 1000;
let forecast;
let alerts;
let rainMap;
const nearby = [
  'gage_station,report_time,poll_time,id',
  'gage_station,12/29/2026 08:45:00,12/29/2026 08:35:00,34',
  'gage_station,12/29/2026 08:45:00,12/29/2026 08:35:00,54',
  'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
  'gage_rain,12/29/2026 08:45:00,37.815933,-122.062450,34,Rocky Ridge,Inch,2.00',
  'gage_rain,12/29/2026 08:45:00,37.738100,-121.994800,54,Wiedemann Hill,Inch,1.33'
].join('\n');

function brief(...args) {
  return runBrief('San', 'Ramon', 'CA', ...args);
}

function rainHistory() {
  return {
    time: Array.from({ length: 96 }, (_, i) => hour(9) - (95 - i) * 900),
    rain: Array(96).fill(0),
    showers: Array(96).fill(0)
  };
}

async function runBrief(...args) {
  console.log.mockClear();
  const program = new Command().name('weather').exitOverride();
  registerAll(program);
  await program.parseAsync(['brief', ...args], { from: 'user' });
  return stripVTControlCharacters(console.log.mock.calls.flat().join('\n'));
}

describe('weather brief', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Date, 'now').mockReturnValue(hour(9) * 1000);
    alerts = [];
    rainMap = null;
    forecast = {
      timezone: 'America/Los_Angeles',
      current: { time: hour(9), temperature_2m: 54, weather_code: 2 },
      daily: {
        sunrise: [hour(7)],
        sunset: [hour(17)],
        temperature_2m_max: [61],
        temperature_2m_min: [43]
      },
      hourly: {
        time: Array.from({ length: 26 }, (_, h) => hour(h)),
        temperature_2m: Array(26).fill(60),
        weather_code: Array(26).fill(2),
        wind_speed_10m: Array(26).fill(5),
        precipitation_probability: Array(26).fill(10)
      }
    };
    http.get.mockImplementation(async (url) => {
      if (url.includes('ccflood.us')) return { data: rainMap };
      if (url.includes('geocoding'))
        return {
          data: {
            results: [
              {
                name: 'San Ramon',
                country_code: 'US',
                admin1: 'California',
                latitude: 37.78,
                longitude: -121.98
              }
            ]
          }
        };
      if (url.endsWith('/forecast')) return { data: forecast };
      if (url.endsWith('/active')) return { data: { features: alerts } };
      return { data: {} };
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await cleanup();
  });

  afterEach(async () => {
    await clearCache();
    await saveConfig({});
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('summarizes current conditions and the local day', async () => {
    const output = await brief();
    expect(output).toContain('Tuesday · San Ramon, US');
    expect(output).toContain('54°F · partly cloudy');
    expect(output).toContain('High 61°F');
    expect(output).toContain('Low 43°F');
    expect(output).toContain('light jacket');
  });

  it('prefers the nearest reporting gauge, even with a cached model forecast', async () => {
    forecast.minutely_15 = rainHistory();
    rainMap = nearby;
    const program = new Command();
    registerAll(program);
    await program.parseAsync(['now', 'San Ramon CA', '--json'], { from: 'user' });
    http.get.mockClear();
    const text = await brief();
    expect(text).toContain('Rain 24h  1.33 in');
    expect(text).toContain('Source    Wiedemann Hill · Contra Costa County');
    expect(text).toContain('Observed  8:45 AM PST');
    expect(text).toMatch(/Wiedemann Hill · Contra Costa County · [0-9.]+ mi away/);
    expect(http.get).toHaveBeenCalledTimes(2);
    http.get.mockClear();
    const result = JSON.parse(await brief('--json'));
    expect(result.rainfall24h).toMatchObject({
      amount: 1.33,
      unit: 'in',
      end: hour(9) - 900,
      estimated: false,
      source: 'Contra Costa County',
      station: 'Wiedemann Hill'
    });
    expect(http.get).not.toHaveBeenCalled();
  });

  it('refreshes legacy gauge labels without expiring the forecast', async () => {
    await brief();
    const cache = await loadCache();
    const entry = Object.values(cache)[0];
    entry.rainGauges = {
      checkedAt: Date.now(),
      observations: [
        {
          station: 'Gauge 123',
          stationId: 'USGS-123',
          source: 'USGS',
          end: hour(9),
          distanceKm: 2,
          mm: 10
        }
      ]
    };
    await saveCache(cache);
    rainMap = nearby;
    http.get.mockClear();
    expect(await brief()).toContain('Wiedemann Hill');
    expect(http.get.mock.calls.some(([url]) => url.endsWith('/forecast'))).toBe(false);
    http.get.mockClear();
    await brief();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('lists nearby stations and switches modes against the same cached readings', async () => {
    rainMap = nearby;
    const list = JSON.parse(await brief('--list-gauges', '--json'));
    expect(list.stations.map((s) => s.stationId)).toEqual(['54', '34']);
    expect(list.stations[0].distanceKm).toBeLessThan(list.stations[1].distanceKm);
    http.get.mockClear();
    const table = await brief('--list-gauges');
    expect(table).toMatch(/Rocky Ridge +[\d.]+ mi +2\.00 in +34\n/);
    expect(table).toMatch(/\n\n  Contra Costa County · 8:45 AM PST$/);
    expect(table.match(/8:45 AM PST/g)).toHaveLength(1);
    const average = JSON.parse(await brief('--gauge', 'weighted', '--json'));
    expect(average.gaugeSelection.used).toBe('weighted');
    expect(average.rainfall24h.stations).toHaveLength(2);
    expect(average.rainfall24h.amount).toBeGreaterThan(1.33);
    expect(average.rainfall24h.amount).toBeLessThan((1.33 + 2) / 2);
    const text = await brief('--gauge', 'weighted');
    expect(text).toContain('(weighted)');
    expect(text).toMatch(/\(weighted\)\n\n  Wiedemann Hill +[\d.]+ mi    1\.33 in/);
    expect(text).toMatch(/  Rocky Ridge +[\d.]+ mi    2\.00 in/);
    expect(text).toContain('\n\n  Contra Costa County · 8:45 AM PST');
    expect(text.match(/Contra Costa County/g)).toHaveLength(1);
    expect(text).not.toContain('away');
    expect(text.match(/8:45 AM PST/g)).toHaveLength(1);
    expect(await brief('--gauge', '34')).toContain('Rain 24h  2.00 in');
    expect(await brief()).toContain('Rain 24h  1.33 in');
    expect(http.get).not.toHaveBeenCalled();
  });

  it('persists station and weighted choices, supports one-off overrides and resets to nearest', async () => {
    rainMap = nearby;
    await setDefaultLocation('San Ramon CA');
    async function configure(choice) {
      const program = new Command();
      registerAll(program);
      await program.parseAsync(['config', '--gauge', choice], { from: 'user' });
    }
    await configure('34');
    expect(await runBrief()).toContain('Source    Rocky Ridge');
    expect(await runBrief('--gauge', 'nearest')).toContain('Source    Wiedemann Hill');
    expect(JSON.parse(await runBrief('--json')).gaugeSelection).toEqual({
      requested: '34',
      used: 'preferred'
    });
    await configure('weighted');
    expect(await runBrief()).toContain('(weighted)');
    await configure('nearest');
    expect(await runBrief()).toContain('Source    Wiedemann Hill');
    expect(await loadConfig()).toEqual({ defaultLocation: 'San Ramon CA' });
  });

  it('reports an unavailable preferred gauge and uses the nearest valid station', async () => {
    rainMap = nearby;
    const text = await brief('--gauge', 'USGS-001234');
    expect(text).toContain('USGS-001234 unavailable, using nearest gauge');
    expect(text).toContain('Source    Wiedemann Hill');
  });

  it('reports a missing station when only the model is available', async () => {
    forecast.minutely_15 = rainHistory();
    forecast.minutely_15.rain[25] = 25.4;
    expect(await brief('--gauge', '34')).toContain('34 unavailable, using Open-Meteo');
    expect(await brief('--list-gauges')).toContain('No recent gauge readings');
    expect(JSON.parse(await brief('--gauge', 'weighted', '--json')).gaugeSelection.used).toBe(
      'model'
    );
  });

  it('rejects invalid gauge choices before making requests', async () => {
    http.get.mockClear();
    await expect(brief('--gauge', 'prefered')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(http.get).not.toHaveBeenCalled();
  });

  it('honors a dry gauge and refreshes it when stale even on a forecast cache hit', async () => {
    forecast.minutely_15 = rainHistory();
    forecast.minutely_15.rain[50] = 25.4;
    rainMap = [
      'gage_station,poll_time,id',
      'gage_station,12/29/2026 07:40:00,31',
      'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
      'gage_rain,12/29/2026 07:55:00,37.82,-122.00,31,Danville Library,Inch,0.00'
    ].join('\n');
    expect(await brief()).not.toContain('Rain 24h');
    expect(JSON.parse(await brief('--json')).rainfall24h).toMatchObject({
      estimated: false,
      amount: 0,
      stationId: '31'
    });
    vi.mocked(Date.now).mockReturnValue((hour(9) + 20 * 60) * 1000);
    expect(JSON.parse(await brief('--json')).rainfall24h).toMatchObject({
      estimated: true,
      amount: 1,
      source: 'Open-Meteo',
      end: hour(9)
    });
    expect(http.get.mock.calls.filter(([url]) => url.endsWith('/forecast'))).toHaveLength(1);
  });

  it('shows a prior-day observation in metric units without model history', async () => {
    vi.mocked(Date.now).mockReturnValue(hour(0) * 1000);
    forecast.current.time = hour(0);
    rainMap = [
      'gage_station,poll_time,id',
      'gage_station,12/28/2026 23:40:00,31',
      'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
      'gage_rain,12/28/2026 23:50:00,37.82,-122.00,31,Danville Library,Inch,1.50'
    ].join('\n');
    const text = await brief('--celsius');
    expect(text).toContain('Rain 24h  38.1 mm');
    expect(text).toContain('4.78 km away');
    expect(text).toMatch(/Observed  Mon.*11:50 PM PST/);
  });

  it('shows 24 hours of rain and showers across midnight even during alerts', async () => {
    const history = rainHistory();
    history.rain[0] = 20;
    history.showers[95] = 5.4;
    forecast.minutely_15 = history;
    alerts = [{ properties: { event: 'Flood Watch' } }];

    const text = await brief();
    expect(text).toContain('Flood Watch');
    expect(text).toContain('Rain 24h  1.00 in (estimated)');
    expect(text).toContain('Source    Open-Meteo');
    expect(text).toContain('Through   9:00 AM PST');
    expect(text).not.toContain('Outdoors');

    const summary = JSON.parse(await brief('--json'));
    expect(summary.rainfall24h).toEqual({
      amount: 1,
      unit: 'in',
      end: hour(9),
      estimated: true,
      source: 'Open-Meteo'
    });
  });

  it('shows metric rain independently of a dry forecast and includes showers', async () => {
    const history = rainHistory();
    history.showers[50] = 7.5;
    forecast.minutely_15 = history;
    forecast.hourly.precipitation_probability.fill(0);
    expect(await brief('--celsius')).toContain('Rain 24h  7.5 mm');
    expect(JSON.parse(await brief('--celsius', '--json')).rainfall24h.amount).toBe(7.5);
  });

  it('keeps a dry past day out of text, even with snow or rain forecast', async () => {
    forecast.minutely_15 = { ...rainHistory(), snowfall: Array(96).fill(1) };
    forecast.hourly.precipitation_probability[17] = 85;
    const output = await brief();
    expect(output).not.toContain('Rain 24h');
    expect(output).toContain('Bring an umbrella');
    expect(JSON.parse(await brief('--json')).rainfall24h.amount).toBe(0);
  });

  it('shows a trace of rainfall without rounding it down to zero', async () => {
    forecast.minutely_15 = rainHistory();
    forecast.minutely_15.rain[75] = 0.1;
    expect(await brief()).toContain('Rain 24h  <0.01 in');
  });

  it.each([
    ['incomplete', (history) => history.time.shift()],
    [
      'missing',
      (history) => {
        history.rain[25] = null;
      }
    ],
    [
      'negative',
      (history) => {
        history.showers[7] = -1;
      }
    ],
    [
      'duplicate',
      (history) => {
        history.time[15] = history.time[14];
      }
    ],
    [
      'future',
      (history) => {
        history.time[95] += 900;
      }
    ]
  ])('omits a total for %s samples instead of showing a partial sum', async (_, change) => {
    const history = rainHistory();
    history.rain[0] = 2;
    change(history);
    forecast.minutely_15 = history;
    expect(await brief()).not.toContain('Rain 24h');
    expect(JSON.parse(await brief('--json')).rainfall24h).toBeNull();
  });

  it('uses the configured location when no city is supplied', async () => {
    await setDefaultLocation('San Ramon CA');
    const result = JSON.parse(await runBrief('--json'));
    expect(result.location).toBe('San Ramon, US');
    expect(result.date).toBe('2026-12-29');
  });

  it('reports the peak remaining hour using local interval start times', async () => {
    const probabilities = forecast.hourly.precipitation_probability;
    probabilities[9] = 95;
    probabilities[17] = 70;
    probabilities[25] = 100;
    const output = await brief();
    expect(output).toContain('70% from 4 PM to 5 PM');
    expect(output).toContain('Bring an umbrella');
    const [, request] = http.get.mock.calls.find(([url]) => url.endsWith('/forecast'));
    expect(request.params.hourly.split(',')).toContain('precipitation_probability');
  });

  it('selects up to four contiguous mild daylight hours, preferring the driest stretch', async () => {
    const probabilities = forecast.hourly.precipitation_probability;
    probabilities[10] = 25;
    probabilities[15] = 35;
    expect(await brief()).toContain('10 AM – 2 PM');
  });

  it('keeps alerts visible and withholds outdoor suggestions during an alert', async () => {
    alerts = [{ properties: { event: 'High Wind Warning', severity: 'Severe' } }];
    const summary = JSON.parse(await brief('--json'));
    const text = await brief();
    expect(text).toContain('High Wind Warning');
    expect(text).not.toContain('Outdoors');
    expect(summary.alerts).toEqual(['High Wind Warning']);
    expect(summary.tips).toEqual([]);
    expect(summary.outdoors).toBeNull();
  });

  it('distinguishes missing values from zero, including missing daily extremes', async () => {
    forecast.daily = {};
    forecast.hourly.precipitation_probability = [];
    const summary = JSON.parse(await brief('--json'));
    expect(summary.precipitation).toBeNull();
    expect(summary.outdoors).toBeNull();
    expect(summary.high).toBeNull();
    expect(summary.low).toBeNull();
  });

  it('refreshes a still-cached report from yesterday in the location time zone', async () => {
    forecast.current.time = hour(0) - 900;
    vi.mocked(Date.now).mockReturnValue((hour(0) - 900) * 1000);
    expect(await brief()).toContain('Monday');
    forecast.current.time = hour(0);
    vi.mocked(Date.now).mockReturnValue(hour(0) * 1000);
    expect(await brief()).toContain('Tuesday · San Ramon');
    expect(http.get.mock.calls.filter(([url]) => url.endsWith('/forecast'))).toHaveLength(2);
  });

  it('skips incomplete, windy and stormy hours without bridging gaps in metric mode', async () => {
    forecast.current.temperature_2m = 12;
    forecast.hourly.temperature_2m.fill(17);
    forecast.hourly.wind_speed_10m[9] = 9;
    forecast.hourly.precipitation_probability[13] = null;
    forecast.hourly.weather_code[16] = 95;
    forecast.hourly.temperature_2m[17] = 31;
    const summary = JSON.parse(await brief('--celsius', '--json'));
    expect(summary.displayUnit).toBe('celsius');
    expect(summary.outdoors).toEqual({ start: hour(10), end: hour(12) });
    expect(summary.tips).toEqual(['Take a light jacket.']);
  });

  it('reuses a same-day cache and only suggests whole future hours', async () => {
    await brief();
    vi.mocked(Date.now).mockReturnValue((hour(9) + 20 * 60) * 1000);
    http.get.mockClear();
    const summary = JSON.parse(await brief('--json'));
    expect(summary.outdoors).toEqual({ start: hour(10), end: hour(14) });
    expect(http.get).not.toHaveBeenCalled();
  });

  it('shows zero probability after sunset without recommending tomorrow', async () => {
    vi.mocked(Date.now).mockReturnValue(hour(19) * 1000);
    forecast.current.time = hour(19);
    forecast.hourly.precipitation_probability.fill(0);
    const output = await brief();
    expect(output).toContain('0%');
    expect(output).not.toContain('Outdoors');
    expect(output).not.toContain('umbrella');
  });

  it.each([71, 95])('avoids umbrella tips in snow or storms (WMO %i)', async (code) => {
    forecast.hourly.weather_code[13] = code;
    forecast.hourly.precipitation_probability[13] = 82;
    expect(await brief()).not.toContain('umbrella');
  });

  it('waits for a storm to clear at the start of an otherwise mild hour', async () => {
    forecast.hourly.weather_code[9] = 95;
    const summary = JSON.parse(await brief('--json'));
    expect(summary.outdoors).toEqual({ start: hour(10), end: hour(14) });
  });
});
