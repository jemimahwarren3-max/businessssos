export function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export const MONEY_NOTE = `Payment is agreed directly between you and the person you book. Kwetuu does not take payments for bookings.`;
export const COMMERCE_MONEY_NOTE = `Payment is agreed directly between you and the talent. Kwetuu does not take or hold payments. The talent records your payment once they receive it.`;
