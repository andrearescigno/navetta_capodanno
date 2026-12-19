import { KIND_LABEL, type Kind } from '../src/config';

const bookBtn = document.getElementById('book-btn') as HTMLButtonElement | null;
const form = document.getElementById('book-form') as HTMLFormElement | null;

async function refreshTrips(): Promise<void> {
  const r = await fetch(location.pathname);
  if (!r.ok) return;
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  const fresh = doc.getElementById('trips');
  const current = document.getElementById('trips');
  if (fresh && current) current.replaceWith(fresh);

  // The last seat is gone (or bookings closed) meanwhile: show the same message a reload would.
  const status = doc.querySelector('.status');
  if (status) {
    document.querySelector('.act')?.replaceWith(status);
    return;
  }
  doc.querySelectorAll<HTMLInputElement>('input[name=kind]').forEach((f) => {
    const radio = form?.querySelector<HTMLInputElement>(`input[name=kind][value=${f.value}]`);
    if (!radio) return;
    radio.disabled = f.disabled;
    radio.defaultChecked = f.defaultChecked; // what form.reset() goes back to
  });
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
      if (j.booking.kind !== data.kind) {
        const had = KIND_LABEL[j.booking.kind as Kind].toLowerCase();
        showErrors({ form: `Con questo nome e numero c'è già una prenotazione: ${had}. Per cambiarla chiedi all'organizzatore.` });
        return;
      }
      location.assign(`/p/${j.booking.token}`); // the trip page, with the link to pay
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

const prices = document.getElementById('prices') as HTMLDetailsElement | null;
document.addEventListener('click', (ev) => {
  if (prices?.open && !prices.contains(ev.target as Node)) prices.open = false;
});
prices?.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !prices.open) return;
  prices.open = false;
  prices.querySelector('summary')?.focus();
});

// Coming back from a trip page the browser may restore an old copy with stale seats.
window.addEventListener('pageshow', (ev) => {
  if (ev.persisted) location.reload();
});
