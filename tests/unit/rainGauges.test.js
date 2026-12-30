import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import http from '../../src/api/http.js';
import { fetchRainGauges } from '../../src/api/rainGauges.js';

vi.mock('../../src/api/http.js', () => ({ default: { get: vi.fn() } }));

const sys = { country: 'US' };
const sanRamon = { coord: { lat: 37.78, lon: -121.98 }, sys };
const atlanta = { coord: { lat: 33.75, lon: -84.39 }, sys };
const now = Date.parse('2026-07-14T16:00:00Z');
const id = 'a'.repeat(32);
const otherId = 'b'.repeat(32);

function series(key = id, lat = 33.76) {
  return {
    geometry: { coordinates: [-84.39, lat] },
    properties: {
      id: key,
      monitoring_location_id: key === id ? 'USGS-123' : 'USGS-456',
      parameter_code: '00045',
      computation_identifier: 'Decumulated',
      computation_period_identifier: 'Points',
      unit_of_measure: 'in',
      primary: 'Primary',
      end: new Date(now - 6 * 3600000).toISOString()
    }
  };
}

function readings(key = id, end = now) {
  return Array.from({ length: 97 }, (_, i) => ({
    properties: {
      time_series_id: key,
      monitoring_location_id: series(key).properties.monitoring_location_id,
      time: new Date(end - (96 - i) * 900000).toISOString(),
      value: i === 0 ? '4.00' : '0.01',
      parameter_code: '00045',
      unit_of_measure: 'in',
      qualifier: null
    }
  }));
}

function mockUsgs(metadata, rows, names = []) {
  http.get
    .mockResolvedValueOnce({ data: { features: metadata } })
    .mockResolvedValueOnce({ data: { features: names } })
    .mockResolvedValueOnce({ data: { features: rows } });
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  http.get.mockReset().mockResolvedValue({ data: { features: [] } });
});

afterEach(() => vi.restoreAllMocks());

describe('rain gauges', () => {
  it('joins names by ID in one lookup even when USGS returns stations out of order', async () => {
    mockUsgs(
      [series(), series(otherId, 33.78)],
      [...readings(), ...readings(otherId)],
      [
        {
          properties: {
            id: 'USGS-456',
            monitoring_location_name: '771.11 N. Halawa Valley RG at tunnel, Oahu, HI',
            state_code: '15'
          }
        },
        {
          properties: {
            id: 'USGS-123',
            monitoring_location_name: '772.3 Moanalua RG No. 1 at alt 1,000 ft, Oahu, HI',
            state_code: '15'
          }
        }
      ]
    );
    const gauges = await fetchRainGauges(atlanta);
    expect(gauges).toMatchObject([
      { stationId: 'USGS-123', station: 'Moanalua No. 1' },
      { stationId: 'USGS-456', station: 'North Halawa Valley at Tunnel' }
    ]);
    expect(http.get.mock.calls[1][0]).toMatch(/monitoring-locations\/items$/);
    expect(http.get.mock.calls[1][1].params.id).toBe('USGS-123,USGS-456');
    expect(http.get.mock.calls[1][1].signal).toBe(http.get.mock.calls[2][1].signal);
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('sanitizes station labels and keeps the ID for unnamed gauges', async () => {
    mockUsgs(
      [series(), series(otherId, 33.78)],
      [...readings(), ...readings(otherId)],
      [
        { properties: { id: 'USGS-456', monitoring_location_name: '  ' } },
        {
          properties: {
            id: 'USGS-123',
            monitoring_location_name: 'South \x1b[31mRiver   at Atlanta, GA'
          }
        },
        { properties: { id: 'USGS-999', monitoring_location_name: 'Unrelated' } }
      ]
    );
    expect(await fetchRainGauges(atlanta)).toMatchObject([
      { station: 'South River at Atlanta, GA' },
      { station: 'USGS-456' }
    ]);
  });

  it('preserves the observation if station metadata times out', async () => {
    http.get
      .mockResolvedValueOnce({ data: { features: [series()] } })
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ data: { features: readings() } });
    const [gauge] = await fetchRainGauges(atlanta);
    expect(gauge).toMatchObject({ station: 'USGS-123', stationId: 'USGS-123', end: now / 1000 });
    expect(gauge.mm).toBeCloseTo(0.96 * 25.4);
  });

  it('uses the Pacific summer report end and skips offline and invalid gauges', async () => {
    http.get.mockResolvedValueOnce({
      data: [
        'RainMap CSV data',
        'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
        'gage_rain,07/14/2026 08:57:01,37.78,-121.98,1,Offline,Inch,0.80',
        'gage_rain,07/14/2026 08:57:01,37.78,-121.98,2,Missing,Inch,',
        'gage_rain,07/14/2026 08:57:01,37.78,-121.98,3,Bad,Inch,-999',
        'gage_rain,07/14/2026 09:01:01,37.78,-121.98,4,Future,Inch,1.20',
        'gage_rain,07/14/2026 08:57:01,37.82,-122.00,5,Danville\x1b[31m Library,Inch,1.50',
        'gage_station,id,poll_time',
        'gage_station,1,07/13/2026 08:50:00',
        ...[2, 3, 4, 5].map((n) => 'gage_station,' + n + ',07/14/2026 08:50:00')
      ].join('\r\n')
    });
    const [observation] = await fetchRainGauges(sanRamon);
    expect(observation).toMatchObject({ station: 'Danville Library', end: now / 1000 - 179 });
    expect(observation.mm).toBeCloseTo(38.1);
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('compares both providers by distance and deduplicates county stations', async () => {
    http.get.mockResolvedValueOnce({
      data: [
        'gage_station,id,poll_time',
        'gage_station,5,07/14/2026 08:50:00',
        'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
        'gage_rain,07/14/2026 08:57:01,37.82,-122.00,5,Library,Inch,1.50',
        'gage_rain,07/14/2026 08:51:00,37.82,-122.00,5,Library,Inch,1.00'
      ].join('\n')
    });
    const site = series();
    site.geometry.coordinates = [-121.98, 37.79];
    mockUsgs([site], readings());
    const gauges = await fetchRainGauges(sanRamon);
    expect(gauges.map((g) => g.stationId)).toEqual(['USGS-123', '5']);
    expect(gauges[1].mm).toBeCloseTo(38.1);
  });

  it('looks beyond the first three USGS candidates when nearer reports are incomplete', async () => {
    const sites = ['a', 'b', 'c', 'd'].map((letter, i) => {
      const site = series(letter.repeat(32), 33.76 + i / 100);
      site.properties.monitoring_location_id = 'USGS-' + (453 + i);
      return site;
    });
    mockUsgs(sites, []);
    http.get.mockResolvedValueOnce({ data: { features: readings('d'.repeat(32)) } });
    expect(await fetchRainGauges(atlanta)).toMatchObject([{ stationId: 'USGS-456' }]);
    expect(http.get.mock.calls[3][1].params.time_series_id).toBe('d'.repeat(32));
  });

  it('retains complete stations if the next batch times out', async () => {
    const sites = [id, otherId, 'c'.repeat(32), 'd'.repeat(32)].map((key, i) =>
      series(key, 33.76 + i / 100)
    );
    mockUsgs(sites, readings());
    http.get.mockRejectedValueOnce(new Error('timeout'));
    expect(await fetchRainGauges(atlanta)).toMatchObject([{ stationId: 'USGS-123' }]);
    expect(http.get).toHaveBeenCalledTimes(4);
  });

  it('rejects the repeated Pacific hour when the offset is unknown', async () => {
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-11-01T09:20:00Z'));
    http.get.mockResolvedValueOnce({
      data: [
        'gage_station,poll_time,id',
        'gage_station,11/01/2026 01:00:00,31',
        'gage_rain,report_time,latitude,longitude,id,name,rain_units,hour_24',
        'gage_rain,11/01/2026 01:10:00,37.82,-122.00,31,Danville Library,Inch,1.50'
      ].join('\n')
    });
    expect(await fetchRainGauges(sanRamon)).toEqual([]);
  });

  it('uses a complete USGS series if the county is down, ignoring the preceding increment', async () => {
    http.get.mockRejectedValueOnce(new Error('offline'));
    const site = series();
    site.geometry.coordinates = [-122, 37.78];
    mockUsgs([site], readings());
    const [observation] = await fetchRainGauges(sanRamon);
    expect(observation).toMatchObject({ stationId: 'USGS-123', source: 'USGS', end: now / 1000 });
    expect(observation.mm).toBeCloseTo(0.96 * 25.4);
    expect(http.get.mock.calls[2][1].signal).toBe(http.get.mock.calls[0][1].signal);
  });

  it('selects a complete second station without mixing increments from a closer gauge', async () => {
    const other = readings(otherId, now - 900000);
    other.forEach((row) => {
      row.properties.value = '0.00';
    });
    mockUsgs([series(otherId, 33.8), series()], [...other, ...readings().slice(1)]);
    expect((await fetchRainGauges(atlanta))[0]).toMatchObject({
      stationId: 'USGS-456',
      mm: 0,
      end: now / 1000 - 900
    });
    expect(http.get.mock.calls[2][1].params.time_series_id).toBe(id + ',' + otherId);
  });

  it.each([
    ['missing interval', (rows) => rows.splice(60, 1)],
    ['duplicate', (rows) => rows.push(rows[12])],
    [
      'negative',
      (rows) => {
        rows[52].properties.value = '-1';
      }
    ],
    [
      'missing value',
      (rows) => {
        rows[40].properties.value = null;
      }
    ],
    [
      'estimated',
      (rows) => {
        rows[21].properties.qualifier = ['E'];
      }
    ],
    [
      'wrong units',
      (rows) => {
        rows[9].properties.unit_of_measure = 'mm';
      }
    ],
    ['stale', (rows) => rows.splice(-8)]
  ])('rejects a USGS series with %s', async (_, change) => {
    const rows = readings();
    change(rows);
    mockUsgs([series()], rows);
    expect(await fetchRainGauges(atlanta)).toEqual([]);
  });

  it('does not fetch observations for a distant station or running counter', async () => {
    const counter = series();
    counter.properties.computation_identifier = 'Cumulative';
    mockUsgs([counter, series(otherId, 33.85)], []);
    expect(await fetchRainGauges(atlanta)).toEqual([]);
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('does not query US networks outside the US', async () => {
    expect(await fetchRainGauges({ ...atlanta, sys: { country: 'CA' } })).toEqual([]);
    expect(http.get).not.toHaveBeenCalled();
  });

  it('keeps the model fallback available on network errors', async () => {
    http.get.mockRejectedValue(new Error('timeout'));
    expect(await fetchRainGauges(sanRamon)).toEqual([]);
  });
});
