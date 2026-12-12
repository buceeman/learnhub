/**
 * Normalizes a string for header matching (lowercase, trimmed, accents removed).
 */
function normalizeHeader(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Parses an ArrayBuffer from an Excel (.xlsx, .xls) or CSV file.
 * Returns { fileName, sheetNames, sheets: { [name]: { headers, rows } } }.
 */
export async function parseSpreadsheetBuffer(arrayBuffer, fileName = 'Táblázat') {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(arrayBuffer, { type: 'array', codepage: 65001 });
  const sheets = {};

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (matrix.length === 0) continue;

    // Find first non-empty row as header
    let headerRowIdx = 0;
    while (
      headerRowIdx < matrix.length &&
      matrix[headerRowIdx].every((cell) => String(cell).trim() === '')
    ) {
      headerRowIdx++;
    }

    if (headerRowIdx >= matrix.length) continue;

    const headerCounts = new Map();
    const rawHeaders = matrix[headerRowIdx].map((h, i) => {
      const base = String(h || '').trim() || `Oszlop ${i + 1}`;
      const count = (headerCounts.get(base) || 0) + 1;
      headerCounts.set(base, count);
      return count === 1 ? base : `${base} (${count})`;
    });

    const rows = matrix
      .slice(headerRowIdx + 1)
      .filter((row) => row.some((cell) => String(cell).trim() !== ''))
      .map((row) => {
        const obj = {};
        rawHeaders.forEach((header, idx) => {
          obj[header] = String(row[idx] ?? '').trim();
        });
        return obj;
      });

    if (rows.length > 0) {
      sheets[sheetName] = { headers: rawHeaders, rows };
    }
  }

  const validSheetNames = Object.keys(sheets);
  if (validSheetNames.length === 0) {
    throw new Error('A fájl nem tartalmaz olvasható adatokat vagy oszlopokat.');
  }

  return {
    fileName,
    sheetNames: validSheetNames,
    sheets,
  };
}

/**
 * Extracts Google Sheet ID and optional gid from a Google Sheets URL.
 */
export function parseGoogleSheetUrl(url) {
  const trimmed = String(url || '').trim();
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) {
    throw new Error(
      'Érvénytelen Google Táblázat link. Másold be a teljes URL-t (pl. https://docs.google.com/spreadsheets/d/...).'
    );
  }
  const sheetId = idMatch[1];
  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : null;
  return { sheetId, gid };
}

/**
 * Fetches a publicly shared ("Anyone with the link") Google Sheet as CSV and parses it.
 */
export async function fetchGoogleSheet(url) {
  const { sheetId, gid } = parseGoogleSheetUrl(url);
  const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${
    gid ? `&gid=${gid}` : ''
  }`;

  let response;
  try {
    response = await fetch(csvUrl);
  } catch {
    throw new Error(
      'Hálózati hiba a Google Táblázat elérésekor. Ellenőrizd az internetkapcsolatot.'
    );
  }

  if (!response.ok) {
    throw new Error(
      'Nem sikerült letölteni a Google Táblázatot. Győződj meg róla, hogy a megosztás „Bárki, aki rendelkezik a linkkel (Megtekintő)” beállításon van!'
    );
  }

  const text = await response.text();
  const lowerStart = text.trim().slice(0, 200).toLowerCase();
  if (
    lowerStart.startsWith('<!doctype html') ||
    lowerStart.startsWith('<html') ||
    text.includes('ServiceLogin')
  ) {
    throw new Error(
      'A táblázat privát. Állítsd a Google Táblázat megosztását „Bárki, aki rendelkezik a linkkel” módra.'
    );
  }

  const encoder = new TextEncoder();
  const buffer = encoder.encode(text).buffer;
  return parseSpreadsheetBuffer(buffer, 'Google Táblázat');
}

/**
 * Auto-detects Term, Definition, and Example columns for Hungarian & English sheets.
 */
export function detectColumnMapping(headers) {
  let term = '';
  let definition = '';
  let example = '';

  const termKeywords = [
    'fogalom',
    'kifejezes',
    'kerdes',
    'tetel',
    'szo',
    'cim',
    'term',
    'front',
    'concept',
    'question',
    'topic',
  ];
  const defKeywords = [
    'egyszeru definicio',
    'definicio',
    'meghatarozas',
    'leiras',
    'valasz',
    'magyarazat',
    'jelentes',
    'definition',
    'back',
    'answer',
    'meaning',
    'description',
  ];
  const exampleKeywords = [
    'pelda',
    'peldak',
    'alkalmazas',
    'kontextus',
    'megjegyzes',
    'tipp',
    'example',
    'examples',
    'context',
    'hint',
    'note',
  ];

  for (const h of headers) {
    const norm = normalizeHeader(h);
    if (!term && termKeywords.some((k) => norm.includes(k))) {
      term = h;
      continue;
    }
    if (!definition && defKeywords.some((k) => norm.includes(k))) {
      definition = h;
      continue;
    }
    if (!example && exampleKeywords.some((k) => norm.includes(k))) {
      example = h;
      continue;
    }
  }

  // Fallback heuristics if headers are generic (skip obvious index columns like Sorszám / ID)
  const nonIndexHeaders = headers.filter((h) => {
    const n = normalizeHeader(h);
    return n !== 'sorszam' && n !== 'id' && n !== '#' && n !== 'nr' && n !== 'szam';
  });

  if (!term && nonIndexHeaders.length >= 1) {
    term = nonIndexHeaders[0];
  }
  if (!definition) {
    const remaining = nonIndexHeaders.filter((h) => h !== term);
    if (remaining.length >= 1) definition = remaining[0];
  }
  if (!example) {
    const remaining = nonIndexHeaders.filter((h) => h !== term && h !== definition);
    if (remaining.length >= 1) example = remaining[0];
  }

  return { term, definition, example };
}

/**
 * Converts parsed rows into LearnHub cards with initial SM-2 metadata.
 */
export function buildCardsFromRows(rows, mapping) {
  const now = Date.now();
  const cards = [];

  rows.forEach((row, idx) => {
    const term = String(row[mapping.term] || '').trim();
    const definition = String(row[mapping.definition] || '').trim();
    const example = mapping.example ? String(row[mapping.example] || '').trim() : '';

    if (!term || !definition) return;

    cards.push({
      id: `card_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      term,
      definition,
      example,
      mnemonic: '',
      sm2: {
        interval: 0,
        repetition: 0,
        efactor: 2.5,
        nextReview: now,
        lapses: 0,
        totalReviews: 0,
        lastReviewed: null,
      },
    });
  });

  return cards;
}
