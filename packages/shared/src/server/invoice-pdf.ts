import PDFDocument from 'pdfkit';
import { BILLING_RULES, formatPaise, type InvoiceDocument, rupeesInWords } from '../billing';

/*
 * GST tax invoice / credit note as an A4 PDF (ADR-0014). Rendered on demand by the API
 * (download) and the worker (email attachment) from the stored snapshot, so the document is
 * identical every time. Uses the built-in Helvetica font: amounts are written "Rs." because the
 * rupee sign is not in the standard PDF fonts.
 */

const NAVY = '#003C48';
const TEAL = '#0C6078';
const MUTED = '#5B7480';
const LINE = '#C5D0D6';
const LEFT = 48;
const RIGHT = 547; // A4 width 595 − 48
const WIDTH = RIGHT - LEFT;

const rs = (paise: number) => `Rs. ${formatPaise(paise)}`;
const dateText = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(
    new Date(iso),
  );

export function renderInvoicePdf(invoice: InvoiceDocument): Promise<Buffer> {
  const credit = invoice.type === 'CREDIT_NOTE';
  const doc = new PDFDocument({
    size: 'A4',
    margin: LEFT,
    info: {
      Title: `${credit ? 'Credit note' : 'Tax invoice'} ${invoice.number}`,
      Author: invoice.issuer.name,
      CreationDate: new Date(invoice.issuedAt),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // Title
  doc
    .fillColor(NAVY)
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(credit ? 'CREDIT NOTE' : 'TAX INVOICE', LEFT, 48);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text(credit ? 'Issued under Section 34 of the CGST Act, 2017' : 'Original for recipient');

  // Issuer (left) and document details (right)
  const top = 100;
  const issuer = invoice.issuer;
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text(issuer.name, LEFT, top, {
    width: 280,
  });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(TEAL)
    .text(issuer.address, { width: 280 })
    .text(`${issuer.state} (State code ${issuer.stateCode})`)
    .text(`GSTIN: ${issuer.gstin ?? '-'}`)
    .text(issuer.pan ? `PAN: ${issuer.pan}` : '')
    .text(issuer.email ?? '');
  const leftBottom = doc.y;

  const meta: [string, string][] = [
    [credit ? 'Credit note no.' : 'Invoice no.', invoice.number],
    ['Date', dateText(invoice.issuedAt)],
    ...(invoice.originalNumber
      ? ([['Against invoice', invoice.originalNumber]] as [string, string][])
      : []),
    ['Place of supply', invoice.placeOfSupply],
    ['Reverse charge', 'No'],
    ...(invoice.paymentReference
      ? ([['Payment ref.', invoice.paymentReference]] as [string, string][])
      : []),
  ];
  let y = top;
  for (const [label, value] of meta) {
    doc.fillColor(MUTED).fontSize(9).text(label, 345, y, { width: 90 });
    doc.fillColor(NAVY).font('Helvetica-Bold').text(value, 435, y, { width: 112, align: 'right' });
    doc.font('Helvetica');
    y += 14;
  }

  // Bill to
  y = Math.max(leftBottom, y) + 18;
  doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor(LINE).lineWidth(1).stroke();
  y += 10;
  const buyer = invoice.buyer;
  doc.fillColor(MUTED).fontSize(9).text('Bill to', LEFT, y);
  doc
    .fillColor(NAVY)
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(buyer.name, LEFT, y + 12, { width: 320 });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(TEAL)
    .text(buyer.address, { width: 320 })
    .text(`${buyer.state} (State code ${buyer.stateCode})`)
    .text(buyer.gstin ? `GSTIN: ${buyer.gstin}` : 'GSTIN: Unregistered')
    .text(buyer.email ?? '');
  y = doc.y + 16;

  // Lines table (flat, with dividers)
  const cols = [
    { title: '#', x: LEFT, w: 20, align: 'left' as const },
    { title: 'Description', x: LEFT + 22, w: 230, align: 'left' as const },
    { title: 'SAC', x: LEFT + 256, w: 50, align: 'left' as const },
    { title: 'Qty', x: LEFT + 306, w: 30, align: 'right' as const },
    { title: 'Rate', x: LEFT + 340, w: 75, align: 'right' as const },
    { title: 'Amount', x: LEFT + 419, w: WIDTH - 419, align: 'right' as const },
  ];
  // 4pt padding inside the table edges.
  const cellX = (col: { x: number; align: 'left' | 'right' }) =>
    col.align === 'right' ? col.x - 4 : col.x + 4;
  doc.rect(LEFT, y, WIDTH, 20).fill('#E8EEF1');
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(8);
  for (const col of cols) {
    doc.text(col.title.toUpperCase(), cellX(col), y + 6, { width: col.w, align: col.align });
  }
  y += 24;
  doc.font('Helvetica').fontSize(9).fillColor(NAVY);
  invoice.lines.forEach((line, index) => {
    const cells = [
      String(index + 1),
      line.description,
      line.sac,
      String(line.quantity),
      rs(line.unitPaise),
      rs(line.amountPaise),
    ];
    const height = Math.max(
      ...cells.map((cell, i) => doc.heightOfString(cell, { width: cols[i]!.w })),
    );
    cells.forEach((cell, i) => {
      const col = cols[i]!;
      doc.text(cell, cellX(col), y, { width: col.w, align: col.align });
    });
    y += height + 8;
    doc
      .moveTo(LEFT, y - 4)
      .lineTo(RIGHT, y - 4)
      .strokeColor(LINE)
      .stroke();
  });

  // Totals
  const totals: [string, string, boolean][] = [];
  if (invoice.adjustmentPaise > 0) {
    totals.push([
      `Less: ${invoice.adjustmentLabel ?? 'Adjustment'}`,
      `- ${rs(invoice.adjustmentPaise)}`,
      false,
    ]);
  }
  const rate = BILLING_RULES.GST_RATE_BPS / 100;
  totals.push(['Taxable value', rs(invoice.taxablePaise), false]);
  if (invoice.igstPaise > 0 || (invoice.cgstPaise === 0 && invoice.sgstPaise === 0)) {
    totals.push([`IGST @ ${rate}%`, rs(invoice.igstPaise), false]);
  } else {
    totals.push([`CGST @ ${rate / 2}%`, rs(invoice.cgstPaise), false]);
    totals.push([`SGST @ ${rate / 2}%`, rs(invoice.sgstPaise), false]);
  }
  totals.push([credit ? 'Total credit' : 'Total', rs(invoice.totalPaise), true]);
  y += 4;
  for (const [label, value, strong] of totals) {
    doc
      .font(strong ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(strong ? 11 : 9)
      .fillColor(strong ? NAVY : TEAL)
      .text(label, LEFT + 250, y, { width: 170, align: 'right' })
      .text(value, LEFT + 419, y, { width: WIDTH - 419, align: 'right' });
    y += strong ? 18 : 14;
  }

  y += 6;
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(NAVY)
    .text(`Amount in words: ${rupeesInWords(invoice.totalPaise)}`, LEFT, y, { width: WIDTH });

  doc
    .fontSize(8)
    .fillColor(MUTED)
    .text('This is a computer-generated document and does not need a signature.', LEFT, 770, {
      width: WIDTH,
      align: 'center',
    });

  doc.end();
  return done;
}

/** An invoice as stored in the database (structural: no Prisma types in shared). */
export interface StoredInvoice {
  type: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  issuedAt: Date;
  issuer: unknown;
  buyer: unknown;
  lines: unknown;
  placeOfSupply: string;
  adjustmentPaise: number;
  adjustmentLabel: string | null;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  originalInvoice: { number: string } | null;
}

/** Rebuilds the printable document from a stored invoice (API download, worker email). */
export function invoiceDocumentFromRecord(
  invoice: StoredInvoice,
  paymentReference: string | null,
): InvoiceDocument {
  return {
    type: invoice.type,
    number: invoice.number,
    issuedAt: invoice.issuedAt.toISOString(),
    originalNumber: invoice.originalInvoice?.number ?? null,
    issuer: invoice.issuer as InvoiceDocument['issuer'],
    buyer: invoice.buyer as InvoiceDocument['buyer'],
    placeOfSupply: invoice.placeOfSupply,
    lines: invoice.lines as InvoiceDocument['lines'],
    adjustmentPaise: invoice.adjustmentPaise,
    adjustmentLabel: invoice.adjustmentLabel,
    taxablePaise: invoice.taxablePaise,
    cgstPaise: invoice.cgstPaise,
    sgstPaise: invoice.sgstPaise,
    igstPaise: invoice.igstPaise,
    totalPaise: invoice.totalPaise,
    paymentReference,
  };
}

/** "DM-2026-27-00042.pdf" */
export const invoiceFilename = (number: string) => `${number.replace(/\//g, '-')}.pdf`;
