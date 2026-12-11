export interface RawDatasetSummary {
  name: string;
  path: string;
  rows: number;
  columns: string[];
  sample: Record<string, string>[];
}

export function parseCsv(text: string, sampleLimit = 8): { columns: string[]; rows: Record<string, string>[] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
  }

  const columns = (rows.shift() ?? []).map((value) => value.trim());
  const parsedRows = rows.map((values) =>
    Object.fromEntries(columns.map((column, index) => [column, (values[index] ?? '').trim()]))
  );

  return {
    columns,
    rows: parsedRows.slice(0, sampleLimit),
  };
}

export async function loadRawDataset(
  name: string,
  path: string,
  sampleLimit = 8
): Promise<RawDatasetSummary> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Unable to load ${name}`);
  const text = await response.text();
  const parsed = parseCsv(text, sampleLimit);
  const lineCount = text.split(/\r?\n/).filter((line) => line.trim()).length;
  return {
    name,
    path,
    rows: Math.max(0, lineCount - 1),
    columns: parsed.columns,
    sample: parsed.rows,
  };
}
