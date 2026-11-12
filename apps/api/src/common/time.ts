const IST_OFFSET_MS = 5.5 * 3600 * 1000;

/** Start of the current calendar month in India (IST), as a UTC instant. */
export function startOfMonthInIndia(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS);
}
