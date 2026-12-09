const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseUtcDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function getTodayUtcString() {
  return new Date().toISOString().slice(0, 10);
}

export function calculateInclusiveDays(startDateStr, endDateStr) {
  const start = parseUtcDate(startDateStr);
  const end = parseUtcDate(endDateStr);
  if (!start || !end) return 0;
  return Math.floor((end - start) / MS_PER_DAY) + 1;
}

export function calculateBookingPrice(pricePerDay, startDateStr, endDateStr, serviceFeePercent = 5) {
  const totalDays = calculateInclusiveDays(startDateStr, endDateStr);
  const rate = Number(pricePerDay);
  const subtotal = Math.round(totalDays * rate * 100) / 100;
  const serviceFee = Math.round(subtotal * (serviceFeePercent / 100) * 100) / 100;
  const totalPrice = Math.round((subtotal + serviceFee) * 100) / 100;

  return {
    totalDays,
    subtotal: subtotal.toFixed(2),
    serviceFee: serviceFee.toFixed(2),
    totalPrice: totalPrice.toFixed(2),
  };
}
