import type { Booking, Direction } from '../db/bookings';
import type { Plan, Stop } from '../lib/plan';
import { CAPACITY } from '../config';
import { Layout } from './Layout';

const DIR_LABEL: Record<Direction, string> = { out: 'Andata', ret: 'Ritorno' };

function Trips(props: { dir: Direction; stops: Stop[]; people: Map<number, Booking> }) {
  const { dir, stops, people } = props;
  const numbers = [...new Set(stops.map((s) => s.trip))].sort((a, b) => a - b);
  return (
    <section>
      <h2>{DIR_LABEL[dir]}</h2>
      {numbers.length === 0 && <p class="muted">Nessuno</p>}
      {numbers.map((n) => {
        const here = stops.filter((s) => s.trip === n).sort((a, b) => a.stop - b.stop);
        return (
          <div class="plan">
            <h3>{`Giro ${n}`} <span class="muted">{`${here.length}/${CAPACITY}`}</span></h3>
            <ol>
              {here.map((s) => {
                const b = people.get(s.id)!;
                const was = dir === 'out' ? b.outTrip : b.retTrip;
                return (
                  <li>
                    <strong>{b.name}</strong>
                    <span class="muted">{(dir === 'out' ? b.pickup : b.dropoff) ?? 'Via mancante'}</span>
                    {was !== n && <span class="changed">{`Era nel giro ${was}`}</span>}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}

/** What the agent proposes, before anything is saved. `raw` is checked again when applied. */
export function PlanPreview(props: { plan: Plan; raw: string; bookings: Booking[] }) {
  const people = new Map(props.bookings.map((b) => [b.id, b]));
  const moved = new Set([
    ...props.plan.out.filter((s) => people.get(s.id)!.outTrip !== s.trip),
    ...props.plan.ret.filter((s) => people.get(s.id)!.retTrip !== s.trip),
  ].map((s) => s.id)).size;
  return (
    <Layout title="Nuovi giri · Navetta" css="/css/admin.css">
      <header><h1>Controlla i nuovi giri</h1></header>
      <p class="lead">{moved === 0 ? 'Nessuno cambia giro, cambia solo l\'ordine delle fermate.' : moved === 1 ? '1 persona cambia giro.' : `${moved} persone cambiano giro.`} Non ho ancora salvato nulla.</p>
      {props.plan.notes.length > 0 && (
        <section class="stack">
          <h3>Note dell'agente</h3>
          <ul class="notes">{props.plan.notes.map((n) => <li>{n}</li>)}</ul>
        </section>
      )}
      <Trips dir="out" stops={props.plan.out} people={people} />
      <Trips dir="ret" stops={props.plan.ret} people={people} />
      <form method="post" action="/admin/import/apply" class="confirm">
        <input type="hidden" name="plan" value={props.raw} />
        <a class="btn" href="/admin">Annulla</a>
        <button type="submit" class="primary">Applica i nuovi giri</button>
      </form>
    </Layout>
  );
}
