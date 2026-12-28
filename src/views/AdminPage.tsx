import type { Booking, Board, Direction } from '../db/bookings';
import { CAPACITY, KIND_LABEL, KINDS, kindOf, MAX_TRIPS, PRICES } from '../config';
import { Layout } from './Layout';
import type { Notify } from '../db/notify';
import { NotifySection } from './NotifySection';
import { PlanSection } from './PlanSection';
import { freeLabel } from './TripTicket';

const DIR_LABEL: Record<Direction, string> = { out: 'Andata', ret: 'Ritorno' };

const romeTime = (utc: string) =>
  new Date(utc.replace(' ', 'T') + 'Z').toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' });

function confirmDelete(name: string): string {
  return `return confirm(${JSON.stringify(`Eliminare la prenotazione di ${name}? Il posto torna libero.`)})`;
}

/** What the person booked besides the trip they are listed under. */
function ticketText(b: Booking, dir: Direction): string {
  const kind = kindOf(b);
  const what = kind === 'both'
    ? (dir === 'out' ? `ritorno giro ${b.retTrip}` : `andata giro ${b.outTrip}`)
    : KIND_LABEL[kind].toLowerCase();
  return `${what}, ${PRICES[kind]} €`;
}

function MoveForm(props: { b: Booking; dir: Direction; counts: number[] }) {
  const current = props.dir === 'out' ? props.b.outTrip : props.b.retTrip;
  const options = props.counts
    .map((c, i) => ({ n: i + 1, free: CAPACITY - c }))
    .filter((t) => t.n !== current && t.free > 0);
  if (options.length === 0) return null;
  return (
    <form method="post" action={`/admin/bookings/${props.b.id}/move`} class="move">
      <input type="hidden" name="dir" value={props.dir} />
      <select name="trip" aria-label={`Sposta ${props.b.name} (${DIR_LABEL[props.dir].toLowerCase()})`}>
        {options.map((t) => <option value={String(t.n)}>{`Giro ${t.n} (${freeLabel(t.free)})`}</option>)}
      </select>
      <button type="submit">Sposta</button>
    </form>
  );
}

function PaidForm({ b, dir }: { b: Booking; dir: Direction }) {
  return (
    <form method="post" action={`/admin/bookings/${b.id}/paid`}>
      <input type="hidden" name="dir" value={dir} />
      <input type="hidden" name="paid" value={b.paid ? '0' : '1'} />
      <button type="submit" class={b.paid ? undefined : 'primary'}>{b.paid ? 'Segna da pagare' : 'Segna pagato'}</button>
    </form>
  );
}

/** Route order; whoever has no stop yet goes last, in booking order. */
function byStop(dir: Direction) {
  const stop = (b: Booking) => (dir === 'out' ? b.outStop : b.retStop) ?? Infinity;
  return (a: Booking, b: Booking) =>
    stop(a) === stop(b) ? a.createdAt.localeCompare(b.createdAt) || a.id - b.id : stop(a) - stop(b);
}

function AddressForm({ b, dir }: { b: Booking; dir: Direction }) {
  return (
    <form method="post" action={`/admin/bookings/${b.id}/address`} class="move">
      <input type="hidden" name="dir" value={dir} />
      <input name="address" maxlength={120} placeholder="Via Roma 12, Comune" value={(dir === 'out' ? b.pickup : b.dropoff) ?? ''}
        aria-label={`${dir === 'out' ? 'Via di carico' : 'Via di scarico'} di ${b.name}`} />
      <button type="submit">Salva via</button>
    </form>
  );
}

function Person(props: { b: Booking; dir: Direction; board: Board }) {
  const { b, dir } = props;
  const address = dir === 'out' ? b.pickup : b.dropoff;
  return (
    <li class={b.paid ? 'paid' : 'due'} id={`${dir}-${b.id}`}>
      <div class="who"><strong>{b.name}</strong><span class="state">{b.paid ? 'Pagato' : 'Da pagare'}</span></div>
      <p class="muted">{`${ticketText(b, dir)}, prenotato il ${romeTime(b.createdAt)}`}</p>
      <p class="address">{address ? `${dir === 'out' ? 'Carico' : 'Scarico'}: ${address}` : 'Via mancante'}</p>
      {b.phone ? (
        <div class="contact">
          <a class="btn" href={`tel:${b.phone}`} aria-label={`Chiama ${b.name}`}>Chiama</a>
          <a class="btn" href={`https://wa.me/${b.phone.replace(/^\+/, '')}`} target="_blank" rel="noopener" aria-label={`Scrivi a ${b.name} su WhatsApp`}>WhatsApp</a>
        </div>
      ) : <p class="muted">Senza telefono</p>}
      {!b.paid && <PaidForm b={b} dir={dir} />}
      <details>
        <summary>Altre azioni</summary>
        <div class="more">
          {b.phone && <p>{b.phone}</p>}
          <AddressForm b={b} dir={dir} />
          <MoveForm b={b} dir={dir} counts={dir === 'out' ? props.board.out : props.board.ret} />
          {b.paid && <PaidForm b={b} dir={dir} />}
          <form method="post" action={`/admin/bookings/${b.id}/delete`} onsubmit={confirmDelete(b.name)}>
            <button type="submit" class="danger">Elimina prenotazione</button>
          </form>
        </div>
      </details>
    </li>
  );
}

function DirectionSection(props: { dir: Direction; board: Board; bookings: Booking[] }) {
  const counts = props.dir === 'out' ? props.board.out : props.board.ret;
  const key = props.dir === 'out' ? 'outTrip' : 'retTrip';
  return (
    <section id={props.dir}>
      <h2>{DIR_LABEL[props.dir]}</h2>
      {counts.map((c, i) => {
        const people = props.bookings.filter((b) => b[key] === i + 1).sort(byStop(props.dir));
        return (
          <div class="trip">
            <h3>{`Giro ${i + 1}`} <span class="muted">{`${c}/${CAPACITY}`}</span></h3>
            {people.length > 0 && <ul>{people.map((b) => <Person b={b} dir={props.dir} board={props.board} />)}</ul>}
          </div>
        );
      })}
    </section>
  );
}

export function AdminPage(props: { board: Board; bookings: Booking[]; party: string; contact: string; notify: Notify; hasToken: boolean; message?: { text: string; ok: boolean } }) {
  const total = props.bookings.length;
  const paid = props.bookings.filter((b) => b.paid);
  const euros = (list: Booking[]) => list.reduce((sum, b) => sum + PRICES[kindOf(b)], 0);
  const s = props.board.settings;
  return (
    <Layout title="Admin · Navetta" css="/css/admin.css">
      <header>
        <h1>Navetta, admin</h1>
        <form method="post" action="/admin/logout"><button type="submit">Esci</button></form>
      </header>
      {props.message && <p class={props.message.ok ? 'msg ok' : 'msg err'} role="status">{props.message.text}</p>}

      <dl class="summary">
        <div><dt>Prenotati</dt><dd>{total}</dd></div>
        <div><dt>Pagati</dt><dd>{paid.length}</dd></div>
        <div><dt>Da pagare</dt><dd>{total - paid.length}</dd></div>
        <div><dt>Incassati</dt><dd>{`${euros(paid)} € su ${euros(props.bookings)} €`}</dd></div>
      </dl>

      <nav aria-label="Sezioni">
        <a class="btn" href="#out">Andata</a>
        <a class="btn" href="#ret">Ritorno</a>
        <a class="btn" href="#organize">Organizza</a>
        <a class="btn" href="#add">Aggiungi</a>
        <a class="btn" href="#settings">Impostazioni</a>
        <a class="btn" href="#notify">Notifiche</a>
      </nav>

      <DirectionSection dir="out" board={props.board} bookings={props.bookings} />
      <DirectionSection dir="ret" board={props.board} bookings={props.bookings} />

      <PlanSection bookings={props.bookings} bookingsOpen={s.bookingsOpen} />

      <section id="add">
        <h2>Aggiungi prenotazione</h2>
        <form method="post" action="/admin/bookings" class="stack">
          <label>Nome e cognome<input name="name" required maxlength={60} /></label>
          <label>Telefono (facoltativo)<input name="phone" type="tel" /></label>
          <label>Biglietto
            <select name="kind">
              {KINDS.map((k) => <option value={k} selected={k === 'both'}>{`${KIND_LABEL[k]} (${PRICES[k]} €)`}</option>)}
            </select>
          </label>
          <label>Via di carico, per l'andata (facoltativa)<input name="pickup" maxlength={120} placeholder="Via Roma 12, Comune" /></label>
          <label>Via di scarico, per il ritorno (facoltativa)<input name="dropoff" maxlength={120} placeholder="Via Roma 12, Comune" /></label>
          <button type="submit" class="primary">Aggiungi</button>
        </form>
      </section>

      <section id="settings">
        <h2>Impostazioni</h2>
        <form method="post" action="/admin/settings" class="stack">
          <label>Giri di andata<input name="outTrips" type="number" inputmode="numeric" min={1} max={MAX_TRIPS} value={String(s.outTrips)} required /></label>
          <label>Giri di ritorno<input name="retTrips" type="number" inputmode="numeric" min={1} max={MAX_TRIPS} value={String(s.retTrips)} required /></label>
          <label>Indirizzo della festa<input name="partyAddress" maxlength={120} placeholder="Via Roma 12, Comune" value={props.party} /></label>
          <p class="saved">{props.party ? <>Indirizzo salvato: <strong>{props.party}</strong></> : 'Nessun indirizzo salvato'}</p>
          <label>Il tuo numero, per annullamenti ed esigenze particolari<input name="contactPhone" type="tel" inputmode="tel" value={props.contact} /></label>
          <p class="saved">{props.contact ? <>Visibile sul sito: <strong>{props.contact}</strong></> : 'Nessun numero: sul sito non compare nulla'}</p>
          <label class="check"><input name="bookingsOpen" type="checkbox" checked={s.bookingsOpen} /> Prenotazioni aperte</label>
          <button type="submit" class="primary">Salva</button>
        </form>
      </section>

      <NotifySection n={props.notify} hasToken={props.hasToken} />
    </Layout>
  );
}
