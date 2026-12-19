import { KIND_LABEL, KINDS, PRICES } from '../config';

/** Drop-down in the top right corner of the intro. Opens without JavaScript. */
export function PriceList() {
  return (
    <details class="prices" id="prices">
      <summary>Listino prezzi</summary>
      <dl>
        {KINDS.map((k) => <div><dt>{KIND_LABEL[k]}</dt><dd>{PRICES[k]}&nbsp;€</dd></div>)}
      </dl>
    </details>
  );
}
