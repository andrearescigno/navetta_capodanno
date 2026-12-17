import type { Board } from '../db/bookings';
import { tripStates } from '../lib/trips';
import { CAPACITY } from '../config';
import { Layout } from './Layout';
import { TripTicket } from './TripTicket';

// Runs in <head>: without WebGL or with reduced motion the intro becomes a static image.
const NO_3D = "(function(){var d=document.documentElement,ok=false;try{var c=document.createElement('canvas');ok=!!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){}if(!ok||matchMedia('(prefers-reduced-motion: reduce)').matches)d.classList.add('no-3d')})();";

export type PageState = 'open' | 'sold_out' | 'closed';

export function pageState(board: Board): PageState {
  if (!board.settings.bookingsOpen) return 'closed';
  const hasFree = (a: number[]) => a.some((c) => c < CAPACITY);
  return hasFree(board.out) && hasFree(board.ret) ? 'open' : 'sold_out';
}

export function PublicPage(props: { board: Board; paypal: string; token?: string }) {
  const state = pageState(props.board);
  return (
    <Layout title="Navetta per Capodanno" css="/css/site.css" head={<script dangerouslySetInnerHTML={{ __html: NO_3D }} />}>
      <section id="intro" aria-label="Introduzione">
        <div class="stage">
          <canvas id="scene" aria-hidden="true"></canvas>
          <img class="hero-fallback" src="/img/hero-fallback.webp" alt="Una macchina di notte su una strada illuminata dai lampioni" />
          <div class="title" id="title">
            <h1>Navetta per<br />Capodanno</h1>
            <p>Ti porto alla festa e ti riporto a casa. 20&nbsp;€ per andata e ritorno, 6 posti per giro.</p>
          </div>
          <div class="hint" id="hint">Scorri per prenotare il posto<i></i></div>
          <div class="fade" id="fade"></div>
        </div>
      </section>

      <main id="booking" data-paypal={props.paypal} data-state={state} data-token={props.token}>
        <h2>I giri</h2>
        <p class="lead">Ti prenoti e prendi il primo posto libero all'andata e al ritorno. Quando un giro è pieno si apre il successivo.</p>

        <div class="cols" id="trips">
          <div>
            <h3 class="grp">Andata</h3>
            {tripStates(props.board.out).map((t) => <TripTicket t={t} />)}
          </div>
          <div>
            <h3 class="grp">Ritorno</h3>
            {tripStates(props.board.ret).map((t) => <TripTicket t={t} />)}
          </div>
        </div>

        <section id="mine" class="mine" aria-live="polite"></section>

        {state === 'open' ? (
          <div class="act">
            <button class="cta" id="book-btn" type="button">Prendi il tuo posto</button>
            <form id="book-form" class="form" hidden novalidate>
              <label>Nome e cognome<input name="name" autocomplete="name" maxlength={60} required /></label>
              <p class="err" data-for="name"></p>
              <label>Telefono<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required /></label>
              <p class="err" data-for="phone"></p>
              <div class="hp" aria-hidden="true"><label>Sito web<input name="website" tabindex={-1} autocomplete="off" /></label></div>
              <button class="cta" type="submit">Prenota il posto</button>
              <p class="err" data-for="form"></p>
            </form>
            <p class="note">Dopo la prenotazione paghi i 20&nbsp;€ con PayPal.</p>
          </div>
        ) : (
          <p class="status">{state === 'closed' ? 'Prenotazioni chiuse' : 'Posti esauriti'}</p>
        )}
      </main>
      <script type="module" src="/js/booking.js"></script>
      <script type="module" src="/js/scene.js"></script>
    </Layout>
  );
}
