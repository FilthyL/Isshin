// RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes.
export function parseCSV(text, sep = ',') {
  const s = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const TITLE_COLS = /^(name|title|original title|game|game name|series|show|book|movie|film)$/i;

const isHeader = (r) => r.some((c) => TITLE_COLS.test(c.trim())) && !r.some((c) => /^\d[\d\-.:/ ]*$/.test(c.trim()));

// Turn rows into objects keyed by the header: normally the first row that
// looks like one. Exports with a preamble ("... export v7", as Letterboxd
// lists have) repeat header-like rows, so there the last one wins.
export function toRecords(rows) {
  const preamble = /export v\d+/i.test(rows[0]?.[0] || '');
  let h = -1;
  for (let i = 0; i < rows.length - 1; i++) {
    if (isHeader(rows[i])) { h = i; if (!preamble) break; }
  }
  if (h < 0) return { header: [], records: [] };
  const header = rows[h].map((c) => c.trim());
  const records = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length === 1 && !r[0].trim()) continue;
    const o = {};
    header.forEach((k, j) => { o[k] = (r[j] ?? '').trim(); });
    records.push(o);
  }
  return { header, records };
}

export function pick(rec, ...names) {
  for (const n of names) {
    const k = Object.keys(rec).find((x) => x.toLowerCase() === n.toLowerCase());
    if (k && rec[k]) return rec[k];
  }
  return '';
}
