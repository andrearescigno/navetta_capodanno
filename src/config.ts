export const CAPACITY = 6;
export const MAX_TRIPS = 20;

/** When the trips run, shown to passengers. */
export const WHEN = 'I giri di andata iniziano dopo la mezzanotte, quelli di ritorno a fine festa.';
/** The seat is certain; the organiser may only rearrange the trips once everyone has booked. */
export const PROVISIONAL = 'Una volta prenotato, il posto è tuo. A prenotazioni chiuse può cambiare solo l\'ordine dei giri.';

/** Direction names, also used in the trip page address. */
export const DIR_WORD = { out: 'andata', ret: 'ritorno' } as const;

/** Ticket kinds: outbound only, return only, both ways. */
export type Kind = 'out' | 'ret' | 'both';
export const KINDS: readonly Kind[] = ['out', 'ret', 'both'];
export const PRICES: Record<Kind, number> = { out: 10, ret: 15, both: 20 };
export const KIND_LABEL: Record<Kind, string> = {
  out: 'Solo andata', ret: 'Solo ritorno', both: 'Andata e ritorno',
};

export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

export function kindOf(b: { outTrip: number | null; retTrip: number | null }): Kind {
  if (b.retTrip === null) return 'out';
  return b.outTrip === null ? 'ret' : 'both';
}

/** PayPal.me address without the amount, or '' when the user is not configured (the page then hides the button). */
export function paypalBase(user: string | undefined): string {
  const u = (user ?? '').trim();
  return /^[A-Za-z0-9._-]+$/.test(u) ? `https://paypal.me/${u}` : '';
}
