const decoder = new TextDecoder();

export function* permitBuildingRanges(data, start) {
  for (let offset = start; offset < data.length;) {
    const tab = data.indexOf(9, offset);
    const end = data.indexOf(10, offset);
    if (tab < offset || end <= tab) throw new Error('Invalid permit building');
    yield { offset, tab, end };
    offset = end + 1;
  }
}

export function openPermitPack(data, schema) {
  const parse = (start, end) => JSON.parse(decoder.decode(data.subarray(start, end)));
  if (schema === 1) {
    return { start: 0, readHeader: parse, readRows: JSON.parse };
  }
  if (schema !== 2) throw new Error('Unsupported permit encoding');

  const end = data.indexOf(10);
  if (end < 0) throw new Error('Missing permit dictionaries');
  const [streets, statuses, dates, workTypes, count] = parse(0, end);
  if (![streets, statuses, dates, workTypes].every(Array.isArray)
      || !Number.isSafeInteger(count) || count < 0 || count > (data.length - end) / 3) {
    throw new Error('Invalid permit dictionaries');
  }

  // Keep the strings in the packed byte array. Each record needs only its own
  // description, and most lookups read the rows for just one building.
  const offsets = new Uint32Array(count + 1);
  offsets[0] = end + 1;
  for (let i = 0; i < count; i++) {
    const next = data.indexOf(10, offsets[i]);
    if (next < offsets[i]) throw new Error('Incomplete permit description table');
    offsets[i + 1] = next + 1;
  }
  return {
    start: offsets[count],
    readHeader(start, end) {
      const [bin, addresses, lots] = parse(start, end);
      return [bin, addresses.map(([house, street]) => [house, streets[street]]), lots];
    },
    readRows(payload, lots) {
      return JSON.parse(payload).map(([lot, filing, id, sequence, tracking, status, issued, expires, description, types]) => [
        lot === null ? null : lots[lot],
        filing ?? id.slice(0, 12),
        id, sequence, tracking, statuses[status], dates[issued], dates[expires],
        description === null ? null : parse(offsets[description], offsets[description + 1] - 1),
        workTypes[types],
      ]);
    },
  };
}
