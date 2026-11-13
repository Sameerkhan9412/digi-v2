import { type BulkImportResult } from '@digimart/shared';
import { describe, expect, it } from 'vitest';
import {
  categoryGrid,
  cellText,
  chunkRows,
  mergeResults,
  rowsFromGrid,
  SheetError,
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
    slotsLeft,
    rows,
  });
  const ok = (row: number) => ({
    row,
    name: `P${row}`,
    status: 'ok' as const,
    errors: [],
    productId: null,
  });
  const bad = (row: number) => ({
    row,
    name: `P${row}`,
    status: 'error' as const,
    errors: [{ field: 'name', message: 'x' }],
    productId: null,
  });

  it('renumbers rows by their place in the file and totals the counts', () => {
    const merged = mergeResults([
      { start: 0, result: part([ok(1), bad(2)], 50) },
      { start: 200, result: part([bad(1), ok(2)], 49) },
    ]);
    expect(merged.rows.map((r) => r.row)).toEqual([1, 2, 201, 202]);
    expect(merged).toMatchObject({ total: 4, valid: 2, invalid: 2, slotsLeft: 50 });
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
