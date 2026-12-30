import { Command } from 'commander';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAll } from '../../src/commands/index.js';
import http from '../../src/api/http.js';
import { setDefaultLocation } from '../../src/config.js';
import { clearCache } from '../../src/cache.js';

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

  it('shows 24 hours of rain and showers across midnight even during alerts', async () => {
    const history = rainHistory();
    history.rain[0] = 20;
    history.showers[95] = 5.4;
    forecast.minutely_15 = history;
    alerts = [{ properties: { event: 'Flood Watch' } }];

    const text = await brief();
    expect(text).toContain('Flood Watch');
    expect(text).toContain('Rain 24h  1.00 in (est. through 9 AM)');
    expect(text).not.toContain('Outdoors');

    const summary = JSON.parse(await brief('--json'));
    expect(summary.rainfall24h).toEqual({
      amount: 1,
      unit: 'in',
      end: hour(9),
      estimated: true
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
