import { DIR_WORD } from '../config';
import type { Booking } from '../db/bookings';
import { missingAddresses } from '../lib/plan';

export function PlanSection(props: { bookings: Booking[]; bookingsOpen: boolean }) {
  const missing = missingAddresses(props.bookings);
  return (
    <section id="organize">
      <h2>Organizza i giri</h2>
      <div class="stack">
        <p>Scarica il JSON e dallo a un agente che può usare Google Maps: le istruzioni sono già nel file.</p>
        {props.bookingsOpen && <p class="warn">Chiudi le prenotazioni prima di scaricare: se cambiano, la risposta dell'agente non vale più.</p>}
        {missing.length > 0 && (
          <p class="warn">{`Mancano le vie di: ${missing.map((m) => `${m.name} (${m.dirs.map((d) => DIR_WORD[d]).join(', ')})`).join('; ')}`}</p>
        )}
        <a class="btn primary" href="/admin/export">Scarica JSON</a>
      </div>
      <form method="post" action="/admin/import" enctype="multipart/form-data" class="stack">
        <label>File JSON con la risposta dell'agente<input name="file" type="file" accept=".json,application/json,text/plain" required /></label>
        <button type="submit" class="primary">Controlla la risposta</button>
        <p class="muted">Prima di salvare vedi chi cambia giro.</p>
      </form>
    </section>
  );
}
