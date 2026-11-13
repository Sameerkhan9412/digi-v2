'use client';

import { BULK_PRODUCTS, type BulkImportResult, type SellerCategoryOption } from '@digimart/shared';
import { Badge, Button, buttonClasses, Table, TBody, Td, Th, THead, useToast } from '@digimart/ui';
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  chunkRows,
  downloadCsvTemplate,
  downloadExcelTemplate,
  mergeResults,
  readSpreadsheet,
  type SheetRow,
  TEMPLATE_NOTES,
} from '@/lib/bulk-import';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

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
      toast.show({
        title: `${result.created} ${result.created === 1 ? 'product' : 'products'} added as drafts`,
        variant: 'success',
      });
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

  const busy = stage.name === 'reading' || stage.name === 'checking' || stage.name === 'importing';

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="step-1" className="rounded-card bg-surface p-5 shadow-neu-raised">
        <h2 id="step-1" className="text-lg font-semibold">
          1. Download the template
        </h2>
        <p className="mt-1 text-sm text-teal">
          The Excel file also lists your categories. Fill one product per row, then upload it below.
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
          .csv or .xlsx, up to 2 MB. Nothing is added until you confirm.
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

function Summary({ result }: { result: BulkImportResult }) {
  return (
    <p className="text-sm text-teal">
      {result.total} {result.total === 1 ? 'row' : 'rows'} read:{' '}
      <strong className="text-navy">{result.valid} ready</strong>
      {result.invalid > 0 ? (
        <>
          , <strong className="text-danger-strong">{result.invalid} with problems</strong>
        </>
      ) : null}
      .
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
        {result.slotsLeft < result.total ? (
          <p className="mt-1 text-sm text-warning-strong">
            Your plan has room for {result.slotsLeft} more{' '}
            {result.slotsLeft === 1 ? 'product' : 'products'}. Rows beyond that are skipped.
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
          {result.valid === 0
            ? 'Nothing to add'
            : `Add ${result.valid} ${result.valid === 1 ? 'product' : 'products'} as drafts`}
        </Button>
        <Button variant="ghost" disabled={importing} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {result.invalid > 0 && result.valid > 0 ? (
        <p className="text-sm text-muted">
          Rows with problems are skipped. Fix them in the file and upload only those rows later.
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
  return (
    <section
      aria-labelledby="done"
      className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised"
    >
      <div className="flex items-center gap-2">
        <CheckCircle2 aria-hidden="true" className="size-5 text-success-strong" />
        <h2 id="done" className="text-lg font-semibold">
          {result.created} {result.created === 1 ? 'product' : 'products'} added from {file}
        </h2>
        <Badge variant="neutral">Drafts</Badge>
      </div>
      <p className="text-sm text-teal">
        Open each draft to add photos, then publish it.{' '}
        {result.invalid > 0
          ? `${result.invalid} ${result.invalid === 1 ? 'row was' : 'rows were'} skipped:`
          : ''}
      </p>
      <Problems result={result} />
      <div className="flex flex-wrap gap-3">
        <Link
          href="/seller/products?status=DRAFT"
          className={buttonClasses({ variant: 'primary' })}
        >
          View drafts
        </Link>
        <Button variant="neutral" onClick={onAgain}>
          Upload another file
        </Button>
      </div>
    </section>
  );
}
