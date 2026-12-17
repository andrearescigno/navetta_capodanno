export const CAPACITY = 6;
export const PRICE_EUR = 20;
export const MAX_TRIPS = 20;

/** PayPal.me link for the price, or '' when the user is not configured (the page then hides the button). */
export function paypalUrl(user: string | undefined): string {
  const u = (user ?? '').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(u)) return '';
  return `https://paypal.me/${u}/${PRICE_EUR}EUR`;
}
