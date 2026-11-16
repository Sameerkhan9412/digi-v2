import { type BulkImportResult } from '@digimart/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  categoryGrid,
  cellText,
  chunkRows,
  collectPages,
  EXPORT_HEADER,
  exportGrid,
  mergeResults,
  rowsFromGrid,
  SheetError,
  summarise,
  templateGrid,
} from './bulk-import';

describe('cellText', () => {
  it('reads plain values and the shapes Excel uses', () => {
    expect(cellText('  HDPE ')).toBe('HDPE');
    expect(cellText(95)).toBe('95');
    expect(cellText(null)).toBe('');
    expect(cellText({ richText: [{ text: 'Hello ' }, { text: 'world' }] })).toBe('Hello world');
    expect(cellText({ formula: 'A1*2', result: 190 })).toBe('190');
    expect(cellText({ text: 'acme.com', hyperlink: 'https://acme.com' })).toBe('acme.com');
    expect(cellText({ error: '#N/A' })).toBe('');
    expect(cellText(new Date('2026-11-17T10:00:00Z'))).toBe('2026-11-17');
  });
});

describe('rowsFromGrid', () => {
  it('maps the header row to keys and drops blank rows', () => {
    const rows = rowsFromGrid([
      ['name', 'category', ''],
      ['Pump', 'Pumps', 'ignored'],
      ['', '', ''],
      ['Valve', 'Valves'],
    ]);
    expect(rows).toEqual([
      { name: 'Pump', category: 'Pumps' },
      { name: 'Valve', category: 'Valves' },
    ]);
  });

  it('refuses an empty file or one without column names', () => {
    expect(() => rowsFromGrid([])).toThrow(SheetError);
    expect(() => rowsFromGrid([['', '']])).toThrow(SheetError);
  });
});

describe('chunkRows', () => {
  it('splits rows and remembers where each part starts', () => {
    const chunks = chunkRows([1, 2, 3, 4, 5], 2);
    expect(chunks).toEqual([
      { start: 0, rows: [1, 2] },
      { start: 2, rows: [3, 4] },
      { start: 4, rows: [5] },
    ]);
  });
});

describe('mergeResults', () => {
  const part = (rows: BulkImportResult['rows'], slotsLeft: number): BulkImportResult => ({
    dryRun: true,
    total: rows.length,
    valid: rows.filter((r) => r.status !== 'error').length,
    invalid: rows.filter((r) => r.status === 'error').length,
    created: 0,
    updated: 0,
    slotsLeft,
    rows,
  });
  const ok = (row: number) => ({
    row,
    name: `P${row}`,
    status: 'ok' as const,
    action: 'create' as const,
    errors: [],
    productId: null,
    photos: 0,
  });
  const bad = (row: number) => ({
    row,
    name: `P${row}`,
    status: 'error' as const,
    action: null,
    errors: [{ field: 'name', message: 'x' }],
    productId: null,
    photos: 0,
  });

  it('renumbers rows by their place in the file and totals the counts', () => {
    const merged = mergeResults([
      { start: 0, result: part([ok(1), bad(2)], 50) },
      { start: 200, result: part([bad(1), ok(2)], 49) },
    ]);
    expect(merged.rows.map((r) => r.row)).toEqual([1, 2, 201, 202]);
    expect(merged).toMatchObject({ total: 4, valid: 2, invalid: 2, slotsLeft: 50 });
  });

  it('counts created and updated rows separately', () => {
    const saved = (row: number, status: 'created' | 'updated') => ({
      ...ok(row),
      status,
      action: status === 'created' ? ('create' as const) : ('update' as const),
    });
    const merged = mergeResults([
      { start: 0, result: part([saved(1, 'created'), saved(2, 'updated')], 5) },
      { start: 200, result: part([saved(1, 'updated')], 4) },
    ]);
    expect(merged).toMatchObject({ created: 1, updated: 2 });
  });
});

describe('summarise', () => {
  const row = (
    over: Partial<BulkImportResult['rows'][number]>,
  ): BulkImportResult['rows'][number] => ({
    row: 1,
    name: 'P',
    status: 'ok',
    action: 'create',
    errors: [],
    productId: null,
    photos: 0,
    ...over,
  });

  it('tells new products from updates, counts photo links and keeps the warnings', () => {
    const warning = { field: 'image_urls', message: 'Saved, but the photos could not be fetched' };
    const result = {
      dryRun: false,
      total: 4,
      valid: 3,
      invalid: 1,
      created: 1,
      updated: 1,
      slotsLeft: 3,
      rows: [
        row({ status: 'created', photos: 2 }),
        row({ row: 2, status: 'updated', action: 'update', photos: 1, errors: [warning] }),
        row({ row: 3, status: 'ok', action: 'update' }),
        row({
          row: 4,
          status: 'error',
          action: 'create',
          errors: [{ field: 'name', message: 'x' }],
        }),
      ],
    } satisfies BulkImportResult;
    const summary = summarise(result);
    expect(summary).toMatchObject({ creates: 1, updates: 2, photos: 3 });
    expect(summary.warnings.map((r) => r.row)).toEqual([2]);
  });
});

describe('template', () => {
  it('has the API column names in its header and a valid example row', () => {
    const grid = templateGrid();
    expect(grid[0]).toContain('specifications');
    expect(grid[1]).toHaveLength(grid[0]!.length);
  });

  it('lists categories with their parent and suggested specifications', () => {
    const grid = categoryGrid([
      {
        id: 'c1',
        name: 'Pumps',
        slug: 'pumps',
        parent: { id: 'p', name: 'Machinery', slug: 'machinery' },
        specTemplate: ['Power', 'Head'],
      },
    ]);
    expect(grid[1]).toEqual(['Pumps', 'Machinery', 'pumps', 'Power; Head']);
  });
});

describe('export file', () => {
  it('writes id first, status last, and an empty image_urls column to fill in', () => {
    expect(EXPORT_HEADER[0]).toBe('id');
    expect(EXPORT_HEADER.at(-1)).toBe('status');
    const grid = exportGrid([
      { id: 'p1', name: 'Pepper', category: 'Spices > Pepper', price_min: '640', status: 'ACTIVE' },
    ]);
    expect(grid[0]).toEqual(EXPORT_HEADER);
    const row = grid[1]!;
    expect(row).toHaveLength(EXPORT_HEADER.length);
    expect(row[EXPORT_HEADER.indexOf('id')]).toBe('p1');
    expect(row[EXPORT_HEADER.indexOf('price_min')]).toBe('640');
    expect(row[EXPORT_HEADER.indexOf('image_urls')]).toBe('');
    expect(row[EXPORT_HEADER.indexOf('description')]).toBe('');
  });

  it('reads the exported file back as upload rows with the id intact', () => {
    const grid = exportGrid([{ id: 'p1', name: 'Pepper', status: 'ACTIVE' }]);
    const [row] = rowsFromGrid(grid);
    expect(row).toMatchObject({ id: 'p1', name: 'Pepper', status: 'ACTIVE' });
  });
});

describe('collectPages', () => {
  const page = (n: number, size: number) =>
    Array.from({ length: size }, (_, i) => ({ id: `p${n}-${i}` }));

  it('reads every page until the last', async () => {
    const fetchPage = vi.fn((n: number) => Promise.resolve({ rows: page(n, 2), pageCount: 3 }));
    const result = await collectPages(fetchPage);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ truncated: false });
    expect(result.rows).toHaveLength(6);
  });

  it('stops at the file limit and says it cut the list', async () => {
    const fetchPage = vi.fn((n: number) => Promise.resolve({ rows: page(n, 50), pageCount: 40 }));
    const result = await collectPages(fetchPage, 120);
    expect(result.rows).toHaveLength(120);
    expect(result.truncated).toBe(true);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('does not call a catalogue of exactly the limit truncated', async () => {
    const result = await collectPages(
      () => Promise.resolve({ rows: page(1, 50), pageCount: 1 }),
      50,
    );
    expect(result).toMatchObject({ truncated: false });
    expect(result.rows).toHaveLength(50);
  });

  it('copes with an empty catalogue', async () => {
    await expect(collectPages(() => Promise.resolve({ rows: [], pageCount: 1 }))).resolves.toEqual({
      rows: [],
      truncated: false,
    });
  });
});
