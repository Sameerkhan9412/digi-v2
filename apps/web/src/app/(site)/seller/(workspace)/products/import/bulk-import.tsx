'use client';

import {
  BULK_PRODUCTS,
  type BulkExportRow,
  type BulkImportResult,
  type SellerCategoryOption,
} from '@digimart/shared';
import { Badge, Button, buttonClasses, Table, TBody, Td, Th, THead, useToast } from '@digimart/ui';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  chunkRows,
  collectPages,
  downloadCsvTemplate,
  downloadExcelTemplate,
  downloadProductsCsv,
  downloadProductsExcel,
  mergeResults,
  readSpreadsheet,
  type SheetRow,
  summarise,
  TEMPLATE_NOTES,
} from '@/lib/bulk-import';
import { clientApi, errorMessage, unwrap, unwrapEnvelope } from '@/lib/client-api';

type Stage =
  | { name: 'pick' }
  | { name: 'reading' }
  | { name: 'checking'; file: string }
  | { name: 'checked'; file: string; rows: SheetRow[]; result: BulkImportResult }
  | { name: 'importing'; file: string; rows: SheetRow[]; result: BulkImportResult }
  | { name: 'done'; file: string; result: BulkImportResult };

/** Sends the file's rows in requests the API accepts and joins the answers. */
async function run(rows: SheetRow[], dryRun: boolean): Promise<BulkImportResult> {
  const parts: { start: number; result: BulkImportResult }[] = [];
  for (const chunk of chunkRows(rows, BULK_PRODUCTS.MAX_ROWS)) {
    const result = await unwrap(
      clientApi.POST('/api/v1/seller/products/import', { body: { dryRun, rows: chunk.rows } }),
    );
    parts.push({ start: chunk.start, result });
  }
  return mergeResults(parts);
}

/** The seller's products as upload rows, page by page (at most one file's worth). */
async function loadMyProducts(): Promise<{ rows: BulkExportRow[]; truncated: boolean }> {
  return collectPages(async (page) => {
    const answer = await unwrapEnvelope(
      clientApi.GET('/api/v1/seller/product-export', {
        params: { query: { page, limit: BULK_PRODUCTS.EXPORT_PAGE_SIZE } },
      }),
    );
    const meta = answer.meta as { pageCount?: number } | undefined;
    return { rows: answer.data, pageCount: meta?.pageCount ?? 1 };
  });
}

export function BulkImport({ categories }: { categories: SellerCategoryOption[] }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>({ name: 'pick' });
  const [problem, setProblem] = useState<string | null>(null);

  const reset = () => {
    setProblem(null);
    setStage({ name: 'pick' });
    if (input.current) input.current.value = '';
  };

  async function onFile(file: File) {
    setProblem(null);
    setStage({ name: 'reading' });
    try {
      const rows = await readSpreadsheet(file);
      setStage({ name: 'checking', file: file.name });
      const result = await run(rows, true);
      setStage({ name: 'checked', file: file.name, rows, result });
    } catch (error) {
      setProblem(errorMessage(error));
      setStage({ name: 'pick' });
    }
  }

  async function onImport(current: Extract<Stage, { name: 'checked' }>) {
    setStage({ ...current, name: 'importing' });
    try {
      const result = await run(current.rows, false);
      setStage({ name: 'done', file: current.file, result });
      toast.show({ title: doneTitle(result), variant: 'success' });
    } catch (error) {
      // Rows created before the failure stay; checking again would list them as duplicates.
      setProblem(
        `${errorMessage(error)} Some products may already have been added: check your list.`,
      );
      setStage({ name: 'pick' });
    }
  }

  const download = (task: () => Promise<void>) => () => {
    task().catch((error: unknown) => toast.show({ title: errorMessage(error), variant: 'error' }));
  };

  /** Downloads the seller's own products in the upload layout, to edit and upload again. */
  const downloadMine = (kind: 'xlsx' | 'csv') =>
    download(async () => {
      const { rows, truncated } = await loadMyProducts();
      if (rows.length === 0) {
        toast.show({
          title: 'You have no products yet. Use the template to add some.',
          variant: 'info',
        });
        return;
      }
      if (kind === 'xlsx') await downloadProductsExcel(rows, categories);
      else await downloadProductsCsv(rows);
      if (truncated) {
        toast.show({
          title: `The file holds your first ${rows.length} products: that is the most one upload can take.`,
          variant: 'info',
        });
      }
    });

  const busy = stage.name === 'reading' || stage.name === 'checking' || stage.name === 'importing';

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="step-1" className="rounded-card bg-surface p-5 shadow-neu-raised">
        <h2 id="step-1" className="text-lg font-semibold">
          1. Get a file
        </h2>
        <p className="mt-1 text-sm text-teal">
          <strong className="text-navy">To add new products:</strong> download the template. The
          Excel file also lists your categories. Fill one product per row.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button variant="neutral" onClick={download(() => downloadExcelTemplate(categories))}>
            <FileSpreadsheet aria-hidden="true" className="size-4" />
            Excel template (.xlsx)
          </Button>
          <Button variant="neutral" onClick={download(downloadCsvTemplate)}>
            <Download aria-hidden="true" className="size-4" />
            CSV template
          </Button>
        </div>
        <p className="mt-5 text-sm text-teal">
          <strong className="text-navy">To change products you already have:</strong> download them,
          edit the cells you want to change and upload the file again. Keep the id column as it is.
          Blank cells stay as they are, and nothing is published or removed.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button variant="neutral" onClick={downloadMine('xlsx')}>
            <FileSpreadsheet aria-hidden="true" className="size-4" />
            Download my products (.xlsx)
          </Button>
          <Button variant="neutral" onClick={downloadMine('csv')}>
            <Download aria-hidden="true" className="size-4" />
            Download my products (CSV)
          </Button>
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-brand-strong">
            How to fill it in
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-teal">
            {TEMPLATE_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      </section>

      <section aria-labelledby="step-2" className="rounded-card bg-surface p-5 shadow-neu-raised">
        <h2 id="step-2" className="text-lg font-semibold">
          2. Upload and check
        </h2>
        <p className="mt-1 text-sm text-teal">
          .csv or .xlsx, up to 2 MB. Nothing is saved until you confirm.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={input}
            id="bulk-file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
            }}
          />
          <label
            htmlFor="bulk-file"
            className={buttonClasses({ variant: 'primary' }) + (busy ? ' opacity-60' : '')}
          >
            <Upload aria-hidden="true" className="size-4" />
            {stage.name === 'pick' ? 'Choose file' : 'Choose another file'}
          </label>
          {stage.name === 'reading' ? <span role="status">Reading the file…</span> : null}
          {stage.name === 'checking' ? <span role="status">Checking {stage.file}…</span> : null}
        </div>
        {problem ? (
          <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger-strong">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {problem}
          </p>
        ) : null}
      </section>

      {stage.name === 'checked' || stage.name === 'importing' ? (
        <Review
          file={stage.file}
          result={stage.result}
          importing={stage.name === 'importing'}
          onImport={() => {
            if (stage.name === 'checked') void onImport(stage);
          }}
          onCancel={reset}
        />
      ) : null}

      {stage.name === 'done' ? (
        <Done file={stage.file} result={stage.result} onAgain={reset} />
      ) : null}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 new products, 2 updates" */
function whatItDoes(result: BulkImportResult): string {
  const { creates, updates } = summarise(result);
  const parts = [
    creates > 0 ? plural(creates, 'new product', 'new products') : '',
    updates > 0 ? plural(updates, 'update', 'updates') : '',
  ].filter(Boolean);
  return parts.join(' and ');
}

function doneTitle(result: BulkImportResult): string {
  const parts = [
    result.created > 0 ? `${plural(result.created, 'product', 'products')} added as drafts` : '',
    result.updated > 0 ? `${plural(result.updated, 'product', 'products')} updated` : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Nothing was saved';
}

function Summary({ result }: { result: BulkImportResult }) {
  const { photos } = summarise(result);
  return (
    <p className="text-sm text-teal">
      {plural(result.total, 'row', 'rows')} read:{' '}
      <strong className="text-navy">
        {result.valid} ready{result.valid > 0 ? ` (${whatItDoes(result)})` : ''}
      </strong>
      {result.invalid > 0 ? (
        <>
          , <strong className="text-danger-strong">{result.invalid} with problems</strong>
        </>
      ) : null}
      .
      {photos > 0 ? (
        <>
          {' '}
          <ImageIcon aria-hidden="true" className="inline size-3.5 align-text-bottom" />{' '}
          {plural(photos, 'photo link', 'photo links')} will be fetched after the upload.
        </>
      ) : null}
    </p>
  );
}

function Problems({ result }: { result: BulkImportResult }) {
  const bad = result.rows.filter((r) => r.status === 'error');
  if (bad.length === 0) return null;
  const shown = bad.slice(0, 100);
  return (
    <Table caption="Rows that need fixing">
      <THead>
        <tr>
          <Th>Row</Th>
          <Th>Product</Th>
          <Th>Problem</Th>
        </tr>
      </THead>
      <TBody>
        {shown.map((r) => (
          <tr key={r.row}>
            {/* +1: the file's first row holds the column names. */}
            <Td className="whitespace-nowrap">{r.row + 1}</Td>
            <Td className="min-w-40">{r.name || <span className="text-muted">(no name)</span>}</Td>
            <Td>
              <ul className="space-y-1 text-danger-strong">
                {r.errors.map((e) => (
                  <li key={`${e.field}-${e.message}`}>
                    <span className="font-medium">{e.field}:</span> {e.message}
                  </li>
                ))}
              </ul>
            </Td>
          </tr>
        ))}
        {bad.length > shown.length ? (
          <tr>
            <Td colSpan={3} className="text-muted">
              …and {bad.length - shown.length} more. Fix these first, then upload again.
            </Td>
          </tr>
        ) : null}
      </TBody>
    </Table>
  );
}

function Review({
  file,
  result,
  importing,
  onImport,
  onCancel,
}: {
  file: string;
  result: BulkImportResult;
  importing: boolean;
  onImport: () => void;
  onCancel: () => void;
}) {
  return (
    <section
      aria-labelledby="step-3"
      className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised"
    >
      <div>
        <h2 id="step-3" className="text-lg font-semibold">
          3. Review {file}
        </h2>
        <Summary result={result} />
        {result.rows.some((r) => r.errors.some((e) => e.message.includes('product limit'))) ? (
          <p className="mt-1 text-sm text-warning-strong">
            Your plan has room for {result.slotsLeft} more{' '}
            {result.slotsLeft === 1 ? 'product' : 'products'}. New products beyond that are skipped.
          </p>
        ) : null}
      </div>
      <Problems result={result} />
      <div className="flex flex-wrap gap-3">
        <Button
          variant="accent"
          disabled={result.valid === 0 || importing}
          loading={importing}
          onClick={onImport}
        >
          {result.valid === 0 ? 'Nothing to save' : `Save: ${whatItDoes(result)}`}
        </Button>
        <Button variant="ghost" disabled={importing} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {result.invalid > 0 && result.valid > 0 ? (
        <p className="text-sm text-muted">
          Rows with problems are skipped. Fix them in the file and upload only those rows later. New
          products are saved as drafts.
        </p>
      ) : null}
    </section>
  );
}

function Done({
  file,
  result,
  onAgain,
}: {
  file: string;
  result: BulkImportResult;
  onAgain: () => void;
}) {
  const { photos, warnings } = summarise(result);
  return (
    <section
      aria-labelledby="done"
      className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised"
    >
      <div className="flex flex-wrap items-center gap-2">
        <CheckCircle2 aria-hidden="true" className="size-5 text-success-strong" />
        <h2 id="done" className="text-lg font-semibold">
          {doneTitle(result)} from {file}
        </h2>
        {result.created > 0 ? <Badge variant="neutral">Drafts</Badge> : null}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-teal">
        {result.created > 0 ? (
          <li>New products are drafts: check them, then publish from the Products page.</li>
        ) : null}
        {result.updated > 0 ? <li>Updated products keep their status and their photos.</li> : null}
        {photos > 0 ? (
          <li>
            {plural(photos, 'photo link is', 'photo links are')} being fetched and will appear on
            the products within a minute or two. If a link cannot be fetched, you will get a
            notification.
          </li>
        ) : null}
        {result.invalid > 0 ? (
          <li>{plural(result.invalid, 'row was', 'rows were')} skipped (listed below).</li>
        ) : null}
      </ul>
      {warnings.length > 0 ? (
        <ul role="alert" className="space-y-1 text-sm text-warning-strong">
          {warnings.map((r) => (
            <li key={r.row}>
              Row {r.row + 1} ({r.name || 'no name'}): {r.errors[0]?.message}
            </li>
          ))}
        </ul>
      ) : null}
      <Problems result={result} />
      <div className="flex flex-wrap gap-3">
        <Link href="/seller/products" className={buttonClasses({ variant: 'primary' })}>
          View products
        </Link>
        <Button variant="neutral" onClick={onAgain}>
          Upload another file
        </Button>
      </div>
    </section>
  );
}
