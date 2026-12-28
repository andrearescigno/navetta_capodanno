/** +393331234567 → +39 333 123 4567; other countries stay as they are. */
const pretty = (phone: string) => phone.replace(/^(\+39)(\d{3})(\d{3})(\d+)$/, '$1 $2 $3 $4');

/** Passengers cannot cancel by themselves: they write to the organiser, who removes them from the panel. */
export function ContactNote({ phone }: { phone: string }) {
  if (!phone) return null;
  return (
    <p class="note contact">Devi annullare? Scrivi all'organizzatore: <a href={`https://wa.me/${phone.slice(1)}`} target="_blank" rel="noopener">{pretty(phone)}</a></p>
  );
}
