import { addToken, readTokens, removeToken } from './tokens';

type BookingView = { token: string; name: string; outTrip: number; retTrip: number; paid: boolean };

const main = document.getElementById('booking') as HTMLElement | null;
const mine = document.getElementById('mine') as HTMLElement | null;
const bookBtn = document.getElementById('book-btn') as HTMLButtonElement | null;
const form = document.getElementById('book-form') as HTMLFormElement | null;
const store = window.localStorage;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function ticket(b: BookingView): HTMLElement {
  const wrap = el('article', 'mine-item');
  const tk = el('div', 'tk own');
  tk.setAttribute('aria-label', `Biglietto di ${b.name}`);
  const stub = el('div', 'stub');
  stub.append(el('small', undefined, 'Andata'), el('b', undefined, String(b.outTrip)));
  const body = el('div', 'body');
  body.append(el('p', 'who', b.name), el('p', 'meta', `Andata giro ${b.outTrip}, ritorno giro ${b.retTrip}`));
  if (b.paid) body.append(el('span', 'stamp paid', 'Pagato'));
  else body.append(el('p', 'due', 'Da pagare'));
  tk.append(stub, body);
  wrap.append(tk);

  const actions = el('div', 'mine-actions');
  if (!b.paid && main?.dataset.paypal) {
    const pay = el('a', 'cta small', 'Paga 20 € con PayPal');
    pay.href = main.dataset.paypal;
    pay.target = '_blank';
    pay.rel = 'noopener';
    actions.append(pay);
  }
  const link = `${location.origin}/p/${b.token}`;
  const copy = el('button', 'ghost', 'Copia link');
  copy.type = 'button';
  copy.title = link;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = 'Link copiato';
    } catch {
      window.prompt('Copia il tuo link personale:', link);
    }
  });
  actions.append(copy);
  wrap.append(actions);
  return wrap;
}

async function fetchBooking(token: string): Promise<BookingView | null> {
  const r = await fetch(`/api/bookings/${encodeURIComponent(token)}`);
  if (r.status === 404) {
    removeToken(store, token);
    return null;
  }
  if (!r.ok) return null;
  return r.json();
}

async function renderMine(): Promise<void> {
  if (!mine) return;
  const views = (await Promise.all(readTokens(store).map(fetchBooking))).filter((b): b is BookingView => b !== null);
  mine.replaceChildren(...views.map(ticket));
  if (bookBtn && views.length > 0) bookBtn.textContent = 'Prenota un altro posto';
}

async function refreshTrips(): Promise<void> {
  const r = await fetch(location.pathname);
  if (!r.ok) return;
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  const fresh = doc.getElementById('trips');
  const current = document.getElementById('trips');
  if (fresh && current) current.replaceWith(fresh);
}

function showErrors(errors: Record<string, string>): void {
  form?.querySelectorAll<HTMLElement>('.err').forEach((p) => {
    p.textContent = errors[p.dataset.for ?? ''] ?? '';
  });
}

bookBtn?.addEventListener('click', () => {
  if (!form) return;
  form.reset();
  showErrors({});
  form.hidden = false;
  bookBtn.hidden = true;
  form.querySelector<HTMLInputElement>('input[name=name]')?.focus();
});

form?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]');
  if (submit) submit.disabled = true;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  try {
    const r = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    const j: any = await r.json().catch(() => ({}));
    if (r.ok) {
      addToken(store, j.booking.token);
      form.hidden = true;
      if (bookBtn) bookBtn.hidden = false;
      await Promise.all([renderMine(), refreshTrips()]);
      mine?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (r.status === 400) {
      showErrors(j.errors && Object.keys(j.errors).length ? j.errors : { form: 'Controlla i dati e riprova.' });
    } else if (r.status === 409) {
      showErrors({ form: j.message ?? 'Posti esauriti.' });
      await refreshTrips();
    } else {
      showErrors({ form: 'Il server non ha risposto. Riprova tra poco.' });
    }
  } catch {
    showErrors({ form: 'Connessione assente. Controlla la rete e riprova.' });
  } finally {
    if (submit) submit.disabled = false;
  }
});

if (main?.dataset.token) addToken(store, main.dataset.token);
renderMine();
