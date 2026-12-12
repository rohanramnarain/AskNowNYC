export interface SummerAirTemperature {
  coolest: number;
  warmest: number;
  warmestDate: string;
  firstYear: number;
  lastYear: number;
  samples: number;
}

export function readSummerAirTemperatures(csv: string) {
  const [header, ...rows] = csv.trimEnd().split(/\r?\n/).map(line => line.split(','));
  const idIndex = header.indexOf('NTA_Unq_ID');
  const dates = header.flatMap((column, index) => {
    const match = /^Air_temp_raster_(\d{4})(0[678])(\d{2})$/.exec(column);
    if (!match) return [];
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    const parsed = new Date(date);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new Error('Invalid date in the summer air temperature export');
    }
    return [{ index, date, year: Number(match[1]) }];
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (idIndex < 0 || !rows.length || !dates.length || csv.includes('"') || new Set(dates.map(({ date }) => date)).size !== dates.length) {
    throw new Error('Unexpected summer air temperature export format');
  }

  const areas = new Map<string, SummerAirTemperature | undefined>();
  for (const row of rows) {
    const id = row[idIndex];
    if (row.length !== header.length || !/^\d+$/.test(id) || areas.has(id)) {
      throw new Error('Invalid area in the summer air temperature export');
    }
    let summary: SummerAirTemperature | undefined;
    for (const { index, date, year } of dates) {
      const raw = row[index].trim();
      if (!raw || /^(?:-?inf|nan)$/i.test(raw)) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < -100 || value > 150) throw new Error('Invalid summer air temperature');
      if (!summary) {
        summary = { coolest: value, warmest: value, warmestDate: date, firstYear: year, lastYear: year, samples: 1 };
        continue;
      }
      if (value > summary.warmest) {
        summary.warmest = value;
        summary.warmestDate = date;
      }
      summary.coolest = Math.min(summary.coolest, value);
      summary.lastYear = year;
      summary.samples++;
    }
    areas.set(id, summary);
  }
  return areas;
}
