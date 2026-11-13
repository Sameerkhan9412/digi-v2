import {
  BULK_COLUMNS,
  BULK_PRODUCTS,
  type BulkImportResult,
  type SellerCategoryOption,
} from '@digimart/shared';

/**
 * Reading and writing the bulk-upload spreadsheets in the browser (ADR-0022). The API only ever
 * sees JSON rows. `papaparse` and `exceljs` are loaded on demand, so they cost nothing on any
 * other page.
 */

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** More than a plan can hold; a longer file is almost certainly a mistake. */
export const MAX_FILE_ROWS = 1000;

export type SheetRow = Record<string, string>;

/** Text of a cell: plain values, numbers, and the shapes Excel uses for rich text and formulas. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const cell = value as {
      text?: unknown;
      result?: unknown;
      richText?: { text: string }[];
      error?: unknown;
    };
    if (cell.error) return '';
    if (Array.isArray(cell.richText))
      return cell.richText
        .map((part) => part.text)
        .join('')
        .trim();
    if (cell.result !== undefined) return cellText(cell.result);
    if (cell.text !== undefined) return cellText(cell.text);
  }
  return '';
}

/** Splits rows into requests of at most `size`, keeping each row's position in the file. */
export function chunkRows<T>(rows: readonly T[], size: number): { start: number; rows: T[] }[] {
  const chunks: { start: number; rows: T[] }[] = [];
  for (let start = 0; start < rows.length; start += size) {
    chunks.push({ start, rows: rows.slice(start, start + size) });
  }
  return chunks;
}

/** Joins the answers for each request into one, renumbering rows by their place in the file. */
export function mergeResults(
  parts: readonly { start: number; result: BulkImportResult }[],
): BulkImportResult {
  const rows = parts.flatMap(({ start, result }) =>
    result.rows.map((row) => ({ ...row, row: row.row + start })),
  );
  const valid = rows.filter((r) => r.status !== 'error').length;
  return {
    dryRun: parts.every((p) => p.result.dryRun),
    total: rows.length,
    valid,
    invalid: rows.length - valid,
    created: rows.filter((r) => r.status === 'created').length,
    // The plan's room before the first request; later requests see it already used.
    slotsLeft: parts[0]?.result.slotsLeft ?? 0,
    rows,
  };
}

export class SheetError extends Error {}

/** Header row + data rows to objects; blank rows and blank headers are dropped. */
export function rowsFromGrid(grid: readonly (readonly unknown[])[]): SheetRow[] {
  const [header, ...body] = grid;
  if (!header) throw new SheetError('The file is empty.');
  const names = header.map(cellText);
  if (!names.some(Boolean)) throw new SheetError('The first row must hold the column names.');
  const rows: SheetRow[] = [];
  for (const line of body) {
    const row: SheetRow = {};
    names.forEach((name, index) => {
      if (name) row[name] = cellText(line[index]);
    });
    if (Object.values(row).some(Boolean)) rows.push(row);
  }
  return rows;
}

function checkSize(rows: SheetRow[]): SheetRow[] {
  if (rows.length === 0) throw new SheetError('No product rows found below the column names.');
  if (rows.length > MAX_FILE_ROWS) {
    throw new SheetError(`Upload at most ${MAX_FILE_ROWS} products at a time.`);
  }
  return rows;
}

/** Reads a .csv or .xlsx file chosen by the seller. */
export async function readSpreadsheet(file: File): Promise<SheetRow[]> {
  if (file.size > MAX_FILE_BYTES) throw new SheetError('The file is larger than 2 MB.');
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const { default: Papa } = await import('papaparse');
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' });
    return checkSize(rowsFromGrid(parsed.data));
  }

  if (name.endsWith('.xlsx')) {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch {
      throw new SheetError('This does not look like a valid .xlsx file.');
    }
    const sheet =
      workbook.worksheets.find((s) => s.name.toLowerCase() === 'products') ??
      workbook.worksheets[0];
    if (!sheet) throw new SheetError('The workbook has no sheets.');
    const grid: unknown[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      // exceljs rows are 1-based with an empty slot 0.
      grid.push((row.values as unknown[]).slice(1));
    });
    return checkSize(rowsFromGrid(grid));
  }

  throw new SheetError('Upload a .csv or .xlsx file. Save older .xls files as .xlsx first.');
}

/* ───────────── template ───────────── */

const EXAMPLES: string[][] = [
  [
    'HDPE Granules Natural',
    'HDPE Granules',
    'Product',
    'Virgin natural HDPE granules for pipes and films.',
    '95',
    '110',
    'Kg',
    '1000',
    'Kg',
    'PolyPlus',
    'Grade: Injection; Colour: Natural; Packing: 25 kg bag',
  ],
  [
    'Industrial Pump Repair',
    'Pumps',
    'Service',
    'On-site repair and servicing of industrial pumps.',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ],
];

export const TEMPLATE_NOTES = [
  'One product per row. Keep the column names in the first row.',
  'name and category are required. Everything else is optional.',
  'category: a subcategory name or slug from the Categories sheet. If two share a name, write "Parent > Name".',
  'type: Product or Service (blank means Product).',
  'price_min, price_max: plain numbers in rupees, for example 1250.50.',
  'moq: a whole number. Add its unit in moq_unit.',
  'specifications: Label: Value; Label: Value (up to 30).',
  `Up to ${BULK_PRODUCTS.MAX_ROWS} rows are checked at a time; longer files are split for you.`,
  'Products are added as drafts. Add photos, then publish from the Products page.',
];

export function templateGrid(): string[][] {
  return [[...BULK_COLUMNS], ...EXAMPLES];
}

export function categoryGrid(categories: readonly SellerCategoryOption[]): string[][] {
  return [
    ['category (use this name)', 'parent', 'slug', 'suggested specifications'],
    ...categories.map((c) => [c.name, c.parent?.name ?? '', c.slug, c.specTemplate.join('; ')]),
  ];
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadCsvTemplate(): Promise<void> {
  const { default: Papa } = await import('papaparse');
  // BOM so Excel opens the UTF-8 file with the right encoding.
  save(
    new Blob(['﻿', Papa.unparse(templateGrid())], { type: 'text/csv;charset=utf-8' }),
    'digimart360-products-template.csv',
  );
}

export async function downloadExcelTemplate(
  categories: readonly SellerCategoryOption[],
): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();

  const products = workbook.addWorksheet('Products');
  products.addRows(templateGrid());
  products.getRow(1).font = { bold: true };
  products.columns.forEach((column, index) => {
    column.width = index === 0 || index === 3 || index === 10 ? 38 : 16;
  });
  products.views = [{ state: 'frozen', ySplit: 1 }];

  const sheet = workbook.addWorksheet('Categories');
  sheet.addRows(categoryGrid(categories));
  sheet.getRow(1).font = { bold: true };
  sheet.columns = [{ width: 34 }, { width: 26 }, { width: 34 }, { width: 60 }];

  const guide = workbook.addWorksheet('How to fill');
  guide.getColumn(1).width = 110;
  TEMPLATE_NOTES.forEach((note) => guide.addRow([note]));

  const buffer = await workbook.xlsx.writeBuffer();
  save(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'digimart360-products-template.xlsx',
  );
}
