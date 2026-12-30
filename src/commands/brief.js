import chalk from 'chalk';
import { forecastTimeZone, formatTemp } from '../display.js';
import { wmoToOwm } from '../api/wmoToOwm.js';
import { convertTemperature } from '../units.js';

const HOUR = 3600;

function clock(time, timeZone) {
  return new Date(time * 1000)
    .toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
    .replace(':00', '');
}

function isMild({ temperature, windSpeed, weatherCode }, displayUnit, windUnit) {
  if (!Number.isFinite(temperature) || !Number.isFinite(windSpeed)) return false;
  const degrees = convertTemperature(temperature, displayUnit, 'celsius');
  return (
    degrees >= 10 &&
    degrees <= 28 &&
    windSpeed >= 0 &&
    windSpeed < (windUnit === 'mph' ? 18 : 8) &&
    [0, 1, 2, 3].includes(weatherCode)
  );
}

// Prefer length, then lower total precipitation probability, then the earlier start.
function bestWindow(hours, now, { current, forecast, displayUnit, windUnit }) {
  const { sunrise, sunset } = current.sys;
  if (!Number.isFinite(sunrise) || !Number.isFinite(sunset)) return null;
  // Temperature, wind and sky are snapshots. Require mild conditions at both
  // ends, even when the preceding hour has already ended or had heavy rain.
  const mild = new Set(
    forecast.today.hours
      .filter((sample) => isMild(sample, displayUnit, windUnit))
      .map((sample) => sample.end)
  );
  let best = null;
  let lowestRisk = Infinity;
  let stretch = [];
  for (const hour of hours) {
    const { end, probability } = hour;
    const start = end - HOUR;
    if (
      start < now ||
      start < sunrise ||
      end > sunset ||
      !mild.has(start) ||
      !mild.has(end) ||
      probability >= 30
    )
      continue;
    if (stretch.at(-1)?.end !== start) stretch = [];
    stretch.push(hour);
    if (stretch.length > 4) stretch.shift();
    const risk = stretch.reduce((sum, item) => sum + item.probability, 0);
    const duration = stretch.length * HOUR;
    if (
      !best ||
      duration > best.end - best.start ||
      (duration === best.end - best.start && risk < lowestRisk)
    ) {
      best = { start: end - duration, end };
      lowestRisk = risk;
    }
  }
  return best;
}

function getTips(temperature, displayUnit, peak) {
  const tips = [];
  if (peak?.probability >= 50) {
    const condition = wmoToOwm(peak.weatherCode).main;
    if (condition === 'Snow') tips.push('Plan for snow.');
    else if (condition !== 'Thunderstorm') tips.push('Bring an umbrella.');
  }
  if (Number.isFinite(temperature)) {
    const celsius = convertTemperature(temperature, displayUnit, 'celsius');
    if (celsius < 10) tips.push('Wear a warm coat.');
    else if (celsius < 18) tips.push('Take a light jacket.');
  }
  return tips;
}

export function isToday({ timezone, current }) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: forecastTimeZone(timezone) });
  return day.format(current.dt * 1000) === day.format(Date.now());
}

export function buildBrief(report, gauge = null) {
  const { current, displayUnit, timezone, forecast, alerts } = report;
  const timeZone = forecastTimeZone(timezone);
  const now = Math.floor(Date.now() / 1000);
  const weekday = new Date(now * 1000).toLocaleDateString('en-US', {
    timeZone,
    weekday: 'long'
  });
  const temperature = current.main.temp ?? null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone });
  const date = today.format(now * 1000);
  const hours = forecast.today.hours.filter(
    ({ end, probability }) =>
      end > now &&
      today.format((end - HOUR) * 1000) === date &&
      Number.isFinite(probability) &&
      probability >= 0 &&
      probability <= 100
  );
  const peak = hours.reduce(
    (best, hour) => (!best || hour.probability > best.probability ? hour : best),
    null
  );
  const precipitation = peak && {
    probability: peak.probability,
    start: peak.end - HOUR,
    end: peak.end
  };
  const inches = displayUnit === 'fahrenheit';
  const mm = gauge?.mm ?? current.rain_24h_mm;
  const rainfall24h = Number.isFinite(mm)
    ? {
        amount: inches ? Number((mm / 25.4).toFixed(5)) : Number(mm.toFixed(3)),
        unit: inches ? 'in' : 'mm',
        end: gauge?.end ?? current.dt,
        estimated: !gauge,
        source: gauge?.source ?? 'Open-Meteo',
        ...(gauge && {
          station: gauge.station,
          stationId: gauge.stationId,
          distanceKm: Number(gauge.distanceKm.toFixed(2))
        })
      }
    : null;
  const outdoors = alerts.length ? null : bestWindow(hours, now, report);
  return {
    location: [current.name, current.sys.country].filter(Boolean).join(', '),
    date,
    weekday,
    timeZone,
    displayUnit,
    precipitation,
    rainfall24h,
    outdoors,
    alerts: alerts.map((alert) => alert.event || alert.headline),
    temperature,
    condition: current.weather[0].description,
    high: forecast.today.high,
    low: forecast.today.low,
    tips: alerts.length ? [] : getTips(temperature, displayUnit, peak)
  };
}

export function formatBrief(brief) {
  const temp = (value) => formatTemp(value, brief.displayUnit);
  const lines = [
    ...brief.alerts.map((headline) => chalk.bold.red('Alert     ' + headline)),
    chalk.bold.cyan(brief.weekday + ' · ' + brief.location),
    '',
    'Now       ' + chalk.bold(temp(brief.temperature)) + ' · ' + brief.condition,
    'Today     High ' + chalk.red(temp(brief.high)) + '   Low ' + chalk.blueBright(temp(brief.low))
  ];
  const peak = brief.precipitation;
  const time = (value) => clock(value, brief.timeZone);
  const chance = peak ? peak.probability + '%' : 'Unavailable';
  const interval = peak?.probability ? ' from ' + time(peak.start) + ' to ' + time(peak.end) : '';
  lines.push('Precip    ' + chance + interval);
  if (brief.rainfall24h?.amount > 0) {
    const { amount, unit, end, estimated, source, station } = brief.rainfall24h;
    const precision = unit === 'in' ? 2 : 1;
    const minimum = 10 ** -precision;
    const value = amount < minimum ? '<' + minimum : amount.toFixed(precision);
    const cutoff = new Date(end * 1000);
    const timeZone = brief.timeZone;
    const earlierDay = cutoff.toLocaleDateString('en-CA', { timeZone }) !== brief.date;
    const localTime = cutoff.toLocaleTimeString('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
      ...(earlierDay && { weekday: 'short' })
    });
    lines.push(
      `Rain 24h  ${value} ${unit}${estimated ? ' (estimated)' : ''}`,
      'Source    ' + (station ? station + ' · ' + source : source),
      (estimated ? 'Through   ' : 'Observed  ') + localTime
    );
  }
  if (brief.outdoors) {
    lines.push(
      'Outdoors  ' + chalk.green(time(brief.outdoors.start) + ' – ' + time(brief.outdoors.end))
    );
  }
  if (brief.tips.length) lines.push('', ...brief.tips.map((tip) => chalk.yellow(tip)));
  return lines.join('\n');
}
