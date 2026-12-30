import httpClient from './http.js';
import { stripControlChars } from '../utils/validators.js';

const USGS = 'https://api.waterdata.usgs.gov/ogcapi/v1/collections';
const RAIN_MAP = 'https://www.ccflood.us/txt/current_data.csv';
const RADIUS_KM = 10;
const RAD = Math.PI / 180;
const HOUR = 3600;

function isRecent(end) {
  const age = Date.now() / 1000 - end;
  return age >= 0 && age <= 1.5 * HOUR;
}

export function isFreshGauge({ end, polledAt = end }) {
  return isRecent(end) && isRecent(polledAt);
}

function distanceKm(origin, lat, lon) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return Infinity;
  const a =
    Math.sin(((lat - origin.lat) * RAD) / 2) ** 2 +
    Math.cos(origin.lat * RAD) *
      Math.cos(lat * RAD) *
      Math.sin(((lon - origin.lon) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

function decimal(value) {
  return /^-?\d+(?:\.\d+)?$/.test(String(value)) ? Number(value) : NaN;
}

const pacific = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

// RainMap supplies Pacific wall time with no offset. Round-trip both offsets
// to reject invalid dates and the ambiguous hour when daylight time ends.
function pacificTime(value) {
  const parts = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d)$/.exec(value);
  if (!parts) return NaN;
  const [, month, day, year, hour, minute, second] = parts.map(Number);
  const matches = [7, 8]
    .map((offset) => Date.UTC(year, month - 1, day, hour + offset, minute, second))
    .filter((ms) => pacific.format(ms).replace(',', '') === value);
  return matches.length === 1 ? matches[0] / 1000 : NaN;
}

// Each RainMap section has its own header. Skip quoted or misaligned
// records instead of guessing which column contains the 24-hour total.
function rainMapRows(lines, section) {
  const [header, ...records] = lines.filter((line) => line.startsWith(section + ','));
  if (!header) return [];
  const columns = header.split(',');
  return records
    .filter((line) => !line.includes('"'))
    .map((line) => line.split(','))
    .filter((fields) => fields.length === columns.length)
    .map((fields) => Object.fromEntries(columns.map((name, i) => [name, fields[i]])));
}

async function countyGauges(origin, options) {
  const { data } = await httpClient.get(RAIN_MAP, { ...options, responseType: 'text' });
  if (typeof data !== 'string') return [];
  const lines = data.split(/\r?\n/);
  // The report end is shared by all gauges, including offline stations.
  const polls = new Map(rainMapRows(lines, 'gage_station').map((row) => [row.id, row.poll_time]));
  const gauges = [];
  for (const row of rainMapRows(lines, 'gage_rain')) {
    const distance = distanceKm(origin, decimal(row.latitude), decimal(row.longitude));
    if (distance > RADIUS_KM) continue;
    const inches = decimal(row.hour_24);
    const end = pacificTime(row.report_time);
    const station = stripControlChars(row.name?.replaceAll('&#39;', "'"), { maxLength: 80 });
    const stationId = row.id;
    const polledAt = pacificTime(polls.get(stationId));
    if (
      !station ||
      !/^\d+$/.test(stationId) ||
      row.rain_units !== 'Inch' ||
      !Number.isFinite(inches) ||
      inches < 0 ||
      !isFreshGauge({ end, polledAt })
    )
      continue;
    gauges.push({
      mm: inches * 25.4,
      end,
      polledAt,
      source: 'Contra Costa County',
      station,
      stationId,
      distanceKm: distance
    });
  }
  return gauges;
}

function usgsTotal(series, rows) {
  const samples = rows
    .filter((row) => row.time_series_id === series.id)
    .map((row) => ({ ...row, end: Date.parse(row.time) / 1000 }))
    .sort((a, b) => b.end - a.end);
  if (samples.length < 2 || !isRecent(samples[0].end)) return null;
  const end = samples[0].end;
  const step = end - samples[1].end;
  if (![300, 600, 900, 1800, 3600].includes(step)) return null;

  // Each increment belongs to the interval ending at its timestamp. Require
  // a sample at the opening boundary too, but exclude its preceding rain.
  const count = (24 * HOUR) / step;
  if (samples[count]?.end !== end - 24 * HOUR) return null;
  let inches = 0;
  for (let i = 0; i < count; i++) {
    const row = samples[i];
    const amount = decimal(row.value);
    if (
      row.end !== end - i * step ||
      row.qualifier?.length ||
      row.parameter_code !== '00045' ||
      row.unit_of_measure !== 'in' ||
      row.monitoring_location_id !== series.monitoring_location_id ||
      !Number.isFinite(amount) ||
      amount < 0
    )
      return null;
    inches += amount;
  }
  const stationId = series.monitoring_location_id;
  return {
    mm: inches * 25.4,
    end,
    source: 'USGS',
    station: stationId,
    stationId,
    distanceKm: series.distanceKm
  };
}

function stationName({ monitoring_location_name: value, state_code: state }) {
  if (typeof value !== 'string') return '';
  const name = stripControlChars(value, { maxLength: 120 }).replace(/\s+/g, ' ');
  // Hawaiian rain gauges often include a network number, elevation and
  // island suffix. Keep the place and identifying qualifiers such as No. 1.
  if (state === '15') {
    return name
      .replace(/^\d+\.\d+ /, '')
      .replace(/, (?:Oahu, )?HI$/i, '')
      .replace(/(No\. \d+) at alt [\d,]+ ft$/i, '$1')
      .replace(/ RG\b/g, '')
      .replace(/^N\. /, 'North ')
      .replace(/^S\. /, 'South ')
      .replace(/^E\. /, 'East ')
      .replace(/^W\. /, 'West ')
      .replace(/ at tunnel$/, ' at Tunnel')
      .trim();
  }
  return name;
}

async function usgsStationNames(candidates, options) {
  const ids = [...new Set(candidates.map((s) => s.monitoring_location_id))];
  const names = new Map();
  // Limit URL length and request only the fields needed for display.
  for (let i = 0; i < ids.length && !options.signal.aborted; i += 50) {
    const batch = ids.slice(i, i + 50);
    const result = await httpClient
      .get(USGS + '/monitoring-locations/items', {
        ...options,
        params: {
          f: 'json',
          id: batch.join(','),
          properties: 'id,monitoring_location_name,state_code',
          limit: batch.length
        }
      })
      .catch(() => null);
    if (!Array.isArray(result?.data?.features)) break;
    for (const feature of result.data.features) {
      const site = feature?.properties;
      if (!site || !batch.includes(site.id)) continue;
      const name = stationName(site);
      if (name) names.set(site.id, name);
    }
  }
  return names;
}

async function usgsGauges(origin, options) {
  const { lat, lon } = origin;
  const dy = RADIUS_KM / 110;
  const dx = dy / Math.cos(lat * RAD);
  const bbox = [lon - dx, lat - dy, lon + dx, lat + dy].map((n) => n.toFixed(4)).join(',');
  const { data } = await httpClient.get(USGS + '/time-series-metadata/items', {
    ...options,
    params: {
      f: 'json',
      bbox,
      parameter_code: '00045',
      computation_period_identifier: 'Points',
      limit: 300
    }
  });
  // Metadata can lag the actual readings by several hours. Use it only to
  // weed out inactive stations before requesting their readings.
  const candidates = data.features
    .map(({ properties, geometry }) => {
      const [x, y] = geometry?.coordinates ?? [];
      return { ...properties, distanceKm: distanceKm(origin, decimal(y), decimal(x)) };
    })
    .filter(
      (s) =>
        s.distanceKm <= RADIUS_KM &&
        s.parameter_code === '00045' &&
        s.primary === 'Primary' &&
        s.unit_of_measure === 'in' &&
        s.computation_period_identifier === 'Points' &&
        s.computation_identifier === 'Decumulated' &&
        /^[a-f0-9]{32}$/i.test(s.id) &&
        /^USGS-\d+$/.test(s.monitoring_location_id) &&
        Date.parse(s.end) >= Date.now() - 48 * HOUR * 1000
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);
  // Resolve labels alongside the readings under the same deadline.
  const namesPromise = usgsStationNames(candidates, options);
  const start = new Date(Date.now() - 26 * HOUR * 1000).toISOString().split('.')[0] + 'Z';
  // Three 5-minute series fit within the response size limit. Keep completed
  // batches if a later request times out or fails.
  const gauges = [];
  for (let i = 0; i < candidates.length && !options.signal.aborted; i += 3) {
    const batch = candidates.slice(i, i + 3);
    const result = await httpClient
      .get(USGS + '/continuous/items', {
        ...options,
        params: {
          f: 'json',
          time_series_id: batch.map((s) => s.id).join(','),
          datetime: start + '/..',
          limit: 1200
        }
      })
      .catch(() => null);
    if (!Array.isArray(result?.data?.features)) break;
    const rows = result.data.features.map((feature) => feature?.properties).filter(Boolean);
    for (const series of batch) {
      const observation = usgsTotal(series, rows);
      if (observation) gauges.push(observation);
    }
  }
  const names = await namesPromise;
  for (const gauge of gauges) {
    gauge.station = names.get(gauge.stationId) ?? gauge.stationId;
  }
  return gauges;
}

export async function fetchRainGauges({ coord, sys }) {
  if (sys.country !== 'US' || !Number.isFinite(coord?.lat) || !Number.isFinite(coord.lon))
    return [];
  // Gauge requests are optional. Share one deadline and never retry them.
  const options = {
    timeout: 2000,
    signal: AbortSignal.timeout(3000),
    'axios-retry': { retries: 0 }
  };
  const { lat, lon } = coord;
  const inCountyArea = lat >= 37.63 && lat <= 38.14 && lon >= -122.47 && lon <= -121.5;
  const [county, usgs] = await Promise.all([
    inCountyArea ? countyGauges(coord, options).catch(() => []) : [],
    usgsGauges(coord, options).catch(() => [])
  ]);
  // Station IDs are numeric for the county and USGS-prefixed for USGS.
  // Count each station only once, keeping its most recent complete report.
  const stations = new Map();
  for (const gauge of [...county, ...usgs]) {
    const existing = stations.get(gauge.stationId);
    if (!existing || gauge.end > existing.end) stations.set(gauge.stationId, gauge);
  }
  return [...stations.values()].sort(
    (a, b) => a.distanceKm - b.distanceKm || a.stationId.localeCompare(b.stationId)
  );
}
