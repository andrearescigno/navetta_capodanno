export const CAPACITY = 6;
export const PRICE_EUR = 20;
export const MAX_TRIPS = 20;

export function paypalUrl(user: string): string {
  return `https://paypal.me/${encodeURIComponent(user)}/${PRICE_EUR}EUR`;
}
