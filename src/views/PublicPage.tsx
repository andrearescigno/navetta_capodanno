import type { Board, Booking } from '../db/bookings';
import { tripStates } from '../lib/trips';
import { CAPACITY, KIND_LABEL, kindOf, KINDS, PRICES, type Kind } from '../config';
import { Layout } from './Layout';
import { PriceList } from './PriceList';
import { TripTicket } from './TripTicket';

// Runs in <head>: without WebGL or with reduced motion the intro becomes a static image.
const NO_3D = "(function(){var d=document.documentElement,ok=false;try{var c=document.createElement('canvas');ok=!!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){}if(!ok||matchMedia('(prefers-reduced-motion: reduce)').matches)d.classList.add('no-3d')})();";

export type PageState = 'open' | 'sold_out' | 'closed';

/** Ticket kinds that still have a seat in every direction they cover. */
export function availableKinds(board: Board): Kind[] {
  const out = board.out.some((c) => c < CAPACITY);
  const ret = board.ret.some((c) => c < CAPACITY);
  return KINDS.filter((k) => (k === 'ret' || out) && (k === 'out' || ret));
}

export function pageState(board: Board): PageState {
  if (!board.settings.bookingsOpen) return 'closed';
  return availableKinds(board).length > 0 ? 'open' : 'sold_out';
}

function KindChoice({ available }: { available: Kind[] }) {
  const preselected = available.includes('both') ? 'both' : available[0];
  return (
    <fieldset class="kinds">
      <legend>Biglietto</legend>
      {KINDS.map((k) => (
        <label class="kind">
          <input type="radio" name="kind" value={k} checked={k === preselected} disabled={!available.includes(k)} />
          <span class="kind-name">{KIND_LABEL[k]}</span>
          <span class="kind-full">Posti esauriti</span>
          <b>{PRICES[k]}&nbsp;€</b>
        </label>
      ))}
    </fieldset>
  );
}

/** The CSS hides the block of the direction the chosen ticket does not cover. */
function AddressField(props: { dir: 'out' | 'ret'; name: string; label: string }) {
  return (
    <div data-dir={props.dir}>
      <label>{props.label}<input name={props.name} autocomplete="off" maxlength={120} placeholder="Via Roma 12, Comune" /></label>
      <p class="err" data-for={props.name}></p>
    </div>
  );
}

export function PublicPage(props: { board: Board; own: Booking[]; notice?: string }) {
  const state = pageState(props.board);
  return (
    <Layout title="Navetta per Capodanno" css="/css/site.css" head={<script dangerouslySetInnerHTML={{ __html: NO_3D }} />}>
      <section id="intro" aria-label="Introduzione">
        <div class="stage">
          <canvas id="scene" aria-hidden="true"></canvas>
          <img class="hero-fallback" src="/img/hero-fallback.webp" alt="Una monovolume bianca di notte su una strada illuminata dai lampioni" />
          <div class="title" id="title">
            <h1>Navetta per <br />Capodanno</h1>
          </div>
          <div class="hint" id="hint">Scorri per prenotare il posto<i></i></div>
          <div class="fade" id="fade"></div>
          <PriceList />
        </div>
      </section>

      <main id="booking" data-state={state}>
        {props.notice && <p class="notice" role="status">{props.notice}</p>}
        {props.own.length > 0 && (
          <section class="mine">
            <h2>{props.own.length === 1 ? 'La tua prenotazione' : 'Le tue prenotazioni'}</h2>
            <ul class="people">
              {props.own.map((b) => (
                <li>
                  <div class="who"><strong>{b.name}</strong><span>{KIND_LABEL[kindOf(b)]}</span></div>
                  <a class="pay" href={`/p/${b.token}`} aria-label={`Apri la prenotazione di ${b.name}`}>Apri</a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <h2>I giri</h2>
        <p class="lead">Scegli andata, ritorno o entrambi e prendi il primo posto libero. Quando un giro è pieno si apre il successivo. Tocca un giro per vedere chi c'è e pagare.</p>

        {state === 'open' ? (
          <div class="act">
            <button class="cta" id="book-btn" type="button">Prendi il tuo posto</button>
            <form id="book-form" class="form" hidden novalidate>
              <KindChoice available={availableKinds(props.board)} />
              <p class="err" data-for="kind"></p>
              <label>Nome e cognome<input name="name" autocomplete="name" maxlength={60} required /></label>
              <p class="err" data-for="name"></p>
              <label>Telefono<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required /></label>
              <p class="err" data-for="phone"></p>
              <AddressField dir="out" name="pickup" label="Via di carico (andata)" />
              <AddressField dir="ret" name="dropoff" label="Via di scarico (ritorno)" />
              <p class="note">Serve per organizzare i giri. Non compare sul sito.</p>
              <div class="hp" aria-hidden="true"><label>Sito web<input name="website" tabindex={-1} autocomplete="off" /></label></div>
              <button class="cta" type="submit">Prenota il posto</button>
              <p class="err" data-for="form"></p>
            </form>
            <p class="note">Dopo la prenotazione paghi con PayPal.</p>
          </div>
        ) : (
          <p class="status">{state === 'closed' ? 'Prenotazioni chiuse' : 'Posti esauriti'}</p>
        )}

        <div class="cols" id="trips">
          <div>
            <h3 class="grp">Andata</h3>
            {tripStates(props.board.out).map((t) => <TripTicket t={t} dir="out" />)}
          </div>
          <div>
            <h3 class="grp">Ritorno</h3>
            {tripStates(props.board.ret).map((t) => <TripTicket t={t} dir="ret" />)}
          </div>
        </div>
      </main>
      <footer class="foot">
        <p class="plate">RESCIO NAVETTA</p>
      </footer>
      <script type="module" src="/js/booking.js"></script>
      <script type="module" src="/js/scene.js"></script>
    </Layout>
  );
}
