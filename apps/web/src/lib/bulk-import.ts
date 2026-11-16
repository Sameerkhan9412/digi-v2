import {
  BULK_COLUMNS,
  BULK_PRODUCTS,
  BULK_TEMPLATE_COLUMNS,
  type BulkExportRow,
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
    updated: rows.filter((r) => r.status === 'updated').length,
    // The plan's room before the first request; later requests see it already used.
    slotsLeft: parts[0]?.result.slotsLeft ?? 0,
    rows,
  };
}

/** What a result means for the seller: new products, changed products, photo links, warnings. */
export function summarise(result: BulkImportResult) {
  const good = result.rows.filter((r) => r.status !== 'error');
  return {
    creates: good.filter((r) => r.action === 'create').length,
    updates: good.filter((r) => r.action === 'update').length,
    photos: good.reduce((sum, r) => sum + r.photos, 0),
    // Saved rows that still carry a message (for example photos that could not be queued).
    warnings: result.rows.filter((r) => r.status !== 'error' && r.errors.length > 0),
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
    '',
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
  `image_urls: public https links to photos (.jpg, .png or .webp, under 5 MB), separated by |. Up to ${BULK_PRODUCTS.MAX_IMAGE_URLS} per product. They are fetched a moment after the upload; a link that cannot be fetched is reported in your notifications.`,
  'New products are added as drafts. Add or check photos, then publish from the Products page.',
  'To change products you already have, use "Download my products", edit the cells and upload that file. Rows with an id update that product; blank cells are left as they are. An upload never publishes or unpublishes a product and never removes photos.',
];

export function templateGrid(): string[][] {
  return [[...BULK_TEMPLATE_COLUMNS], ...EXAMPLES];
}

/* ───────────── export (to edit and upload again) ───────────── */

/** The columns of the exported file: everything the upload reads, then the read-only status. */
export const EXPORT_HEADER = [...BULK_COLUMNS, 'status'];

/** Header row + one row per product; `image_urls` is left blank (existing photos stay). */
export function exportGrid(rows: readonly BulkExportRow[]): string[][] {
  return [EXPORT_HEADER, ...rows.map((row) => EXPORT_HEADER.map((column) => row[column] ?? ''))];
}

/**
 * Reads every page of the export, stopping at the file limit. `truncated` is true when the
 * seller has more products than one file can hold.
 */
export async function collectPages(
  fetchPage: (page: number) => Promise<{ rows: BulkExportRow[]; pageCount: number }>,
  maxRows = MAX_FILE_ROWS,
): Promise<{ rows: BulkExportRow[]; truncated: boolean }> {
  const rows: BulkExportRow[] = [];
  let page = 1;
  for (;;) {
    const answer = await fetchPage(page);
    rows.push(...answer.rows);
    if (rows.length >= maxRows)
      return {
        rows: rows.slice(0, maxRows),
        truncated: rows.length > maxRows || page < answer.pageCount,
      };
    if (page >= answer.pageCount || answer.rows.length === 0) return { rows, truncated: false };
    page += 1;
  }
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
    column.width = [0, 3, 10, 11].includes(index) ? 38 : 16;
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

export async function downloadProductsCsv(rows: readonly BulkExportRow[]): Promise<void> {
  const { default: Papa } = await import('papaparse');
  save(
    new Blob(['﻿', Papa.unparse(exportGrid(rows))], { type: 'text/csv;charset=utf-8' }),
    'digimart360-my-products.csv',
  );
}

export async function downloadProductsExcel(
  rows: readonly BulkExportRow[],
  categories: readonly SellerCategoryOption[],
): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();

  const products = workbook.addWorksheet('Products');
  products.addRows(exportGrid(rows));
  products.getRow(1).font = { bold: true };
  // The id and status columns are for reading and matching: grey them so nobody edits them.
  [1, EXPORT_HEADER.length].forEach((column) => {
    products.getColumn(column).font = { color: { argb: 'FF5B7480' } };
  });
  products.getRow(1).font = { bold: true };
  products.columns.forEach((column, index) => {
    column.width = [1, 4, 11, 12].includes(index) ? 38 : 16;
  });
  products.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];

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
    'digimart360-my-products.xlsx',
  );
}
