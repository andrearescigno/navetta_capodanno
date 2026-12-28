import type { Booking, Direction } from '../db/bookings';
import { CAPACITY, KIND_LABEL, kindOf, PRICES, PROVISIONAL, WHEN } from '../config';
import { Layout } from './Layout';
import { ContactNote } from './ContactNote';
import { freeLabel, Holes } from './TripTicket';

const TITLE: Record<Direction, string> = { out: 'Andata', ret: 'Ritorno' };

/** The ticket and, for a round trip, where the other half is. */
function ticketText(b: Booking, dir: Direction): string {
  const kind = kindOf(b);
  if (kind !== 'both') return KIND_LABEL[kind];
  return `${KIND_LABEL.both}, ${dir === 'out' ? `ritorno giro ${b.retTrip}` : `andata giro ${b.outTrip}`}`;
}

/** Public list of one trip. Shows names only: never phone numbers or tokens. */
export function TripPage(props: { dir: Direction; n: number; people: Booking[]; paypal: string; own?: Booking; contact: string }) {
  const { dir, n, people, paypal, own } = props;
  const title = `${TITLE[dir]}, giro ${n}`;
  const free = Math.max(0, CAPACITY - people.length);
  return (
    <Layout title={`${title} · Navetta per Capodanno`} css="/css/site.css">
      <main class="trip-page">
        <a class="back" href="/#booking">Torna ai giri</a>
        <h1>{title}</h1>
        <Holes taken={people.length} />
        <p class="lead">{free === 0 ? 'Completo' : freeLabel(free)}</p>
        {own && <p class="own-note" role="status">Il tuo posto è in questo giro.</p>}
        <p class="when">{WHEN}</p>
        <p class="note">{PROVISIONAL}</p>

        {people.length === 0 ? <p class="status">Ancora nessuno in questo giro.</p> : (
          <ul class="people">
            {people.map((b) => {
              const price = PRICES[kindOf(b)];
              return (
                <li class={b.id === own?.id ? 'own' : undefined}>
                  <div class="who"><strong>{b.name}</strong><span>{ticketText(b, dir)}</span></div>
                  {b.paid
                    ? <span class="stamp">Pagato</span>
                    : paypal
                      ? <a class="pay" href={`${paypal}/${price}EUR`} target="_blank" rel="noopener" aria-label={`Paga ${price} € con PayPal per ${b.name}`}>Paga {price}&nbsp;€</a>
                      : <span class="due">Da pagare {price}&nbsp;€</span>}
                </li>
              );
            })}
          </ul>
        )}
        {people.some((b) => !b.paid) && (
          <p class="note">{paypal
            ? "Si paga con PayPal. Il timbro Pagato compare quando l'organizzatore conferma."
            : "Per pagare chiedi all'organizzatore."}</p>
        )}
        <ContactNote phone={props.contact} />
      </main>
    </Layout>
  );
}
