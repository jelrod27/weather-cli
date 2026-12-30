import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { selectRainfall, formatRainfall } from '../../src/commands/briefRain.js';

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
