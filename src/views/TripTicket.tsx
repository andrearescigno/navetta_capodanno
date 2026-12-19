import type { Direction } from '../db/bookings';
import type { TripView } from '../lib/trips';
import { CAPACITY, DIR_WORD } from '../config';

export const freeLabel = (free: number) => (free === 1 ? '1 posto libero' : `${free} posti liberi`);

export function Holes({ taken }: { taken: number }) {
  return (
    <div class="holes" aria-hidden="true">
      {Array.from({ length: CAPACITY }, (_, i) => <i class={i < taken ? 'h x' : 'h'} />)}
    </div>
  );
}

/** Trips that are already open link to the page with the people on board. */
export function TripTicket({ t, dir }: { t: TripView; dir: Direction }) {
  if (t.state === 'locked') {
    return (
      <div class="tk lock" aria-label={`Giro ${t.n}, non ancora aperto`}>
        <div class="stub"><small>Giro</small><b>{t.n}</b></div>
        <div class="body"><p class="meta">{`Si apre quando il giro ${t.n - 1} è pieno`}</p></div>
      </div>
    );
  }
  return (
    <a class="tk" href={`/giro/${DIR_WORD[dir]}/${t.n}`} aria-label={`Giro ${t.n} di ${DIR_WORD[dir]}, ${t.taken} posti presi su ${CAPACITY}. Vedi chi c'è`}>
      <div class="stub"><small>Giro</small><b>{t.n}</b></div>
      <div class="body">
        <Holes taken={t.taken} />
        <p class="meta">
          {t.state !== 'full' && <span>{freeLabel(t.free)}</span>}
          <span class="see">Vedi chi c'è</span>
        </p>
        {t.state === 'full' && <span class="stamp">Completo</span>}
      </div>
    </a>
  );
}
