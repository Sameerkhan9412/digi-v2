/**
 * Quotation arithmetic in paise (integers) so totals never drift from floating point.
 * The server computes every amount; clients only send quantities, unit prices and GST %.
 */
export interface QuotationLineInput {
  productId?: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

export interface QuotationLine extends Required<Omit<QuotationLineInput, 'productId'>> {
  productId: string | null;
  amount: number;
}

const toPaise = (rupees: number) => Math.round(rupees * 100);
const toRupees = (paise: number) => paise / 100;

export function computeQuotation(items: QuotationLineInput[], gstPercent: number) {
  const lines: QuotationLine[] = items.map((item) => ({
    productId: item.productId ?? null,
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    unitPrice: toRupees(toPaise(item.unitPrice)),
    amount: toRupees(Math.round(item.quantity * toPaise(item.unitPrice))),
  }));
  const subtotalPaise = lines.reduce((sum, line) => sum + toPaise(line.amount), 0);
  const gstPaise = Math.round((subtotalPaise * gstPercent) / 100);
  return {
    lines,
    subtotal: toRupees(subtotalPaise),
    gstAmount: toRupees(gstPaise),
    total: toRupees(subtotalPaise + gstPaise),
  };
}

/** Today's date in India (YYYY-MM-DD): validity dates are calendar days in IST. */
export function todayInIndia(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** `days` calendar days after today in India, as YYYY-MM-DD (default quote validity). */
export function dateInIndia(days: number, now = new Date()): string {
  return todayInIndia(new Date(now.getTime() + days * 86_400_000));
}

/** GST slabs offered in the quotation builder. */
export const GST_RATES = [0, 5, 12, 18, 28] as const;
