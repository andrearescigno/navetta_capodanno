import type { Notify } from '../db/notify';

const Action = (props: { to: string; label: string; primary?: boolean; on?: string }) => (
  <form method="post" action={`/admin/telegram/${props.to}`}>
    {props.on && <input type="hidden" name="on" value={props.on} />}
    <button type="submit" class={props.primary ? 'primary' : undefined}>{props.label}</button>
  </form>
);

export function NotifySection({ n, hasToken }: { n: Notify; hasToken: boolean }) {
  return (
    <section id="notify">
      <h2>Notifiche</h2>
      <div class="stack notify">
        <p>Un messaggio su Telegram per ogni prenotazione fatta dal sito e per ogni annullamento.</p>
        {!hasToken && <p class="warn">Su Cloudflare manca il secret TELEGRAM_BOT_TOKEN con il token del bot.</p>}
        {n.chat && <p>{n.on ? 'Gli avvisi arrivano a ' : 'Notifiche spente. Erano collegate a '}<strong>{n.name}</strong></p>}
        {n.code && n.bot && (
          <>
            <p>1. Apri il bot e premi Avvia. 2. Torna qui e premi "Ho premuto Avvia".</p>
            <a class="btn primary" href={`https://t.me/${n.bot}?start=${n.code}`} target="_blank" rel="noopener">Apri il bot</a>
            <Action to="check" label="Ho premuto Avvia" primary />
            <p class="muted">{`Se il bot non reagisce, mandagli questo messaggio: /start ${n.code}`}</p>
          </>
        )}
        {n.chat && n.on && <Action to="test" label="Invia una prova" primary={!n.code} />}
        {n.chat && <Action to="toggle" on={n.on ? '0' : '1'} label={n.on ? 'Spegni notifiche' : 'Accendi notifiche'} />}
        <Action to="start" label={n.code ? 'Ricomincia il collegamento' : n.chat ? 'Collega un altro Telegram' : 'Collega Telegram'} primary={!n.chat && !n.code} />
      </div>
    </section>
  );
}
