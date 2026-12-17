import type { TripView } from '../lib/trips';
import { CAPACITY } from '../config';

export const freeLabel = (free: number) => (free === 1 ? '1 posto libero' : `${free} posti liberi`);

export function TripTicket({ t }: { t: TripView }) {
  if (t.state === 'locked') {
    return (
      <div class="tk lock" aria-label={`Giro ${t.n}, non ancora aperto`}>
        <div class="stub"><small>Giro</small><b>{t.n}</b></div>
        <div class="body"><p class="meta">{`Si apre quando il giro ${t.n - 1} è pieno`}</p></div>
      </div>
    );
  }
  const holes = Array.from({ length: CAPACITY }, (_, i) => i < t.taken);
  return (
    <div class="tk" aria-label={`Giro ${t.n}, ${t.taken} posti presi su ${CAPACITY}`}>
      <div class="stub"><small>Giro</small><b>{t.n}</b></div>
      <div class="body">
        <div class="holes" aria-hidden="true">
          {holes.map((x) => <i class={x ? 'h x' : 'h'} />)}
        </div>
        {t.state === 'full'
          ? <><p class="meta">&nbsp;</p><span class="stamp">Completo</span></>
          : <p class="meta">{freeLabel(t.free)}</p>}
      </div>
    </div>
  );
}
