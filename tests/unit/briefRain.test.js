import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { selectRainfall, formatRainfall, listGauges } from '../../src/commands/briefRain.js';

const end = Date.parse('2026-07-14T16:00:00Z') / 1000;
const gauges = [1, 2, 3, 4].map((distanceKm, i) => ({
  distanceKm,
  station: 'Station ' + (i + 1),
  source: 'County',
  stationId: String(i + 1),
  end: end - i * 900,
  mm: [0, 11, 22, 999][i]
}));
const select = (choice, stations = gauges) => selectRainfall({}, 'celsius', stations, choice);

describe('rainfall selection', () => {
  it('uses inverse distance on the closest three unrounded values, including dry readings', () => {
    const result = select('weighted');
    const rain = result.rainfall24h;
    expect(rain.amount).toBe(7);
    expect(rain.unit).toBe('mm');
    expect(rain.estimated).toBe(true);
    expect(rain.stations).toHaveLength(3);
    [6 / 11, 3 / 11, 2 / 11].forEach((weight, i) =>
      expect(rain.stations[i].weight).toBeCloseTo(weight)
    );
    expect(rain.end).toBe(end);
    const lines = formatRainfall({
      ...result,
      timeZone: 'America/Los_Angeles',
      date: '2026-07-14'
    });
    expect(lines.map(stripVTControlCharacters)).toEqual([
      'Rain 24h  7.0 mm (weighted)',
      '',
      '  Station 1    1.00 km     0.0 mm · 9:00 AM PDT',
      '  Station 2    2.00 km    11.0 mm · 8:45 AM PDT',
      '  Station 3    3.00 km    22.0 mm · 8:30 AM PDT',
      '',
      '  County'
    ]);
  });

  it('keeps differing sources beside their readings and shares the observation time', () => {
    const result = select('weighted', [
      gauges[0],
      { ...gauges[1], source: 'USGS', end, station: 'Gauge 12' }
    ]);
    const lines = formatRainfall({
      ...result,
      timeZone: 'America/Los_Angeles',
      date: '2026-07-14'
    }).map(stripVTControlCharacters);
    expect(lines.slice(2)).toEqual([
      '  Station 1    1.00 km     0.0 mm · County',
      '  Gauge 12     2.00 km    11.0 mm · USGS',
      '',
      '  9:00 AM PDT'
    ]);
  });

  it('displays the station name and preserves the selectable ID in lists and JSON', () => {
    const site = { ...gauges[1], station: 'Moanalua No. 1', stationId: 'USGS-123', source: 'USGS' };
    const brief = {
      ...select('USGS-123', [site]),
      displayUnit: 'celsius',
      location: 'Kaneohe, US',
      timeZone: 'Pacific/Honolulu',
      date: '2026-07-14'
    };
    const text = formatRainfall(brief).join('\n');
    expect(text).toContain('Source    Moanalua No. 1 · USGS');
    expect(text).not.toContain('USGS-123');
    expect(brief.rainfall24h.stationId).toBe('USGS-123');
    expect(stripVTControlCharacters(listGauges([site], brief, false))).toMatch(
      /Moanalua No\. 1 +2\.00 km +11\.0 mm +USGS-123/
    );
    const fallback = { ...site, station: site.stationId };
    expect(listGauges([fallback], brief, false).match(/USGS-123/g)).toHaveLength(1);
  });

  it('aligns the station list and prints a shared source and time once', () => {
    const brief = {
      displayUnit: 'fahrenheit',
      location: 'Kaneohe, US',
      timeZone: 'Pacific/Honolulu',
      date: '2026-07-14'
    };
    const sites = [
      { ...gauges[0], station: 'Moanalua No. 1', stationId: 'USGS-123', source: 'USGS' },
      {
        ...gauges[1],
        station: 'North Halawa Valley at Tunnel',
        stationId: 'USGS-456',
        source: 'USGS',
        end,
        mm: 254
      }
    ];
    const lines = stripVTControlCharacters(listGauges(sites, brief, false)).split('\n');
    expect(lines).toEqual([
      'Rain gauges · Kaneohe, US',
      '',
      '  Station                         Distance   Rain 24h   Station ID',
      '  Moanalua No. 1                   0.62 mi    0.00 in   USGS-123',
      '  North Halawa Valley at Tunnel    1.24 mi   10.00 in   USGS-456',
      '',
      '  USGS · 6:00 AM HST'
    ]);
    const json = JSON.parse(listGauges(sites, brief, true));
    expect(json.stations.map((s) => [s.stationId, s.source, s.end])).toEqual([
      ['USGS-123', 'USGS', end],
      ['USGS-456', 'USGS', end]
    ]);
  });

  it('keeps differing times associated with the right stations', () => {
    const brief = {
      displayUnit: 'celsius',
      location: 'Test',
      timeZone: 'America/Los_Angeles',
      date: '2026-07-14'
    };
    const lines = stripVTControlCharacters(listGauges(gauges.slice(0, 2), brief, false)).split(
      '\n'
    );
    expect(lines[3]).toMatch(/Station 1.*1 · 9:00 AM PDT$/);
    expect(lines[4]).toMatch(/Station 2.*2 · 8:45 AM PDT$/);
    expect(lines.at(-1)).toBe('  County');
  });

  it('accepts a preferred station outside the closest three', () => {
    expect(select('4').rainfall24h).toMatchObject({
      amount: 999,
      stationId: '4',
      estimated: false
    });
  });

  it('uses the gauge at the exact location without dividing by zero', () => {
    const exact = { ...gauges[0], distanceKm: 0, mm: 3 };
    expect(select('weighted', [exact, ...gauges.slice(1)]).rainfall24h).toMatchObject({
      amount: 3,
      distanceKm: 0,
      estimated: false
    });
  });

  it('uses a single gauge as an observation and preserves missing data', () => {
    expect(select('weighted', [gauges[0]]).rainfall24h).toMatchObject({
      amount: 0,
      estimated: false
    });
    expect(select('weighted', []).rainfall24h).toBeNull();
  });
});
