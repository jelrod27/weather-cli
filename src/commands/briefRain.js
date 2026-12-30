// The API returns distinct stations in increasing distance order. Select on
// unrounded distances and convert units only after computing the total.
function rainAmount(mm, unit) {
  return unit === 'in' ? Number((mm / 25.4).toFixed(5)) : Number(mm.toFixed(3));
}

function stationReading(gauge, unit) {
  return {
    station: gauge.station,
    stationId: gauge.stationId,
    source: gauge.source,
    distanceKm: Number(gauge.distanceKm.toFixed(2)),
    amount: rainAmount(gauge.mm, unit),
    unit,
    end: gauge.end
  };
}

function weightedRain(gauges, unit) {
  const inverse = gauges.map((gauge) => 1 / gauge.distanceKm);
  const total = inverse.reduce((sum, n) => sum + n, 0);
  const weights = inverse.map((n) => n / total);
  const mm = gauges.reduce((sum, gauge, i) => sum + gauge.mm * weights[i], 0);
  return {
    amount: rainAmount(mm, unit),
    unit,
    end: Math.max(...gauges.map((g) => g.end)),
    estimated: true,
    source: 'Weighted average',
    stations: gauges.map((gauge, i) => ({
      ...stationReading(gauge, unit),
      weight: weights[i]
    }))
  };
}

export function selectRainfall(current, displayUnit, gauges, requested) {
  const unit = displayUnit === 'fahrenheit' ? 'in' : 'mm';
  const nearest = gauges[0];
  const preferred = gauges.find((gauge) => gauge.stationId === requested);
  let used = null;
  let rainfall24h = null;
  if (preferred) {
    used = 'preferred';
    rainfall24h = { ...stationReading(preferred, unit), estimated: false };
  } else if (requested === 'weighted' && gauges.length >= 2 && nearest.distanceKm > 0) {
    used = 'weighted';
    rainfall24h = weightedRain(gauges.slice(0, 3), unit);
  } else if (nearest) {
    // An exact match has all the weight in the zero-distance limit.
    used = 'nearest';
    rainfall24h = { ...stationReading(nearest, unit), estimated: false };
  } else if (Number.isFinite(current.rain_24h_mm)) {
    used = 'model';
    rainfall24h = {
      amount: rainAmount(current.rain_24h_mm, unit),
      unit,
      end: current.dt,
      estimated: true,
      source: 'Open-Meteo'
    };
  }
  return { rainfall24h, gaugeSelection: { requested, used } };
}

function distance(km, unit) {
  return unit === 'in' ? (km / 1.609344).toFixed(2) + ' mi' : km.toFixed(2) + ' km';
}

function observationTime(end, { timeZone, date }) {
  const cutoff = new Date(end * 1000);
  const earlierDay = cutoff.toLocaleDateString('en-CA', { timeZone }) !== date;
  return cutoff.toLocaleTimeString('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(earlierDay && { weekday: 'short' })
  });
}

function sourceLabel(reading) {
  return [
    reading.station,
    reading.source,
    distance(reading.distanceKm, reading.unit) + ' away'
  ].join(' · ');
}

function totalLabel({ amount, unit }) {
  const precision = unit === 'in' ? 2 : 1;
  const minimum = 10 ** -precision;
  const value = amount > 0 && amount < minimum ? '<' + minimum : amount.toFixed(precision);
  return value + ' ' + unit;
}

export function formatRainfall(brief) {
  const {
    rainfall24h: rain,
    gaugeSelection: { requested, used }
  } = brief;
  const lines = [];
  if (requested !== 'nearest' && requested !== 'weighted' && used !== 'preferred') {
    const fallback = { nearest: 'using nearest gauge', model: 'using Open-Meteo' };
    lines.push('Gauge     ' + requested + ' unavailable' + (used ? ', ' + fallback[used] : ''));
  }
  if (!rain || rain.amount === 0) return lines;
  const { end, stations } = rain;
  const note = stations ? ' (weighted average)' : rain.estimated ? ' (estimated)' : '';
  lines.push(`Rain 24h  ${totalLabel(rain)}${note}`);
  if (stations) {
    const sameEnd = stations.every((s) => s.end === end);
    stations.forEach((s, i) => {
      const time = sameEnd ? '' : ' · ' + observationTime(s.end, brief);
      const label = i === 0 ? 'Sources   ' : '          ';
      lines.push(`${label}${sourceLabel(s)} · ${totalLabel(s)}${time}`);
    });
    if (sameEnd) lines.push('Observed  ' + observationTime(end, brief));
  } else {
    lines.push(
      'Source    ' + (rain.station ? sourceLabel(rain) : rain.source),
      (rain.estimated ? 'Through   ' : 'Observed  ') + observationTime(end, brief)
    );
  }
  return lines;
}

export function listGauges(gauges, brief, json) {
  const unit = brief.displayUnit === 'fahrenheit' ? 'in' : 'mm';
  const stations = gauges.map((g) => stationReading(g, unit));
  if (json) return JSON.stringify({ location: brief.location, stations }, null, 2);
  if (!stations.length) return 'No recent gauge readings near ' + brief.location + '.';
  return [
    'Reporting gauges near ' + brief.location + ' · Rain 24h',
    ...stations.map((s) => {
      const name = s.source === 'USGS' ? s.stationId : s.stationId + '  ' + s.station;
      return [
        name,
        distance(s.distanceKm, unit),
        totalLabel(s),
        observationTime(s.end, brief)
      ].join(' · ');
    })
  ].join('\n');
}
