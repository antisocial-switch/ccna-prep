// In-app questions and messages. Used instead of confirm() and alert(), which some places the app runs in ignore without a word.
import { esc } from '../util.js';

function open({ title, text, yes, no }) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    let answer = false;
    d.className = 'ask'; d.setAttribute('aria-labelledby', 'ask-t');
    d.innerHTML = `<h2 id="ask-t">${esc(title)}</h2><p>${esc(text)}</p><div class="row">${no ? `<button type="button" class="btn" data-no>${esc(no)}</button>` : ''}<button type="button" class="btn primary" data-yes>${esc(yes)}</button></div>`;
    d.onclose = () => { d.remove(); done(answer); };
    if (no) d.querySelector('[data-no]').onclick = () => d.close();
    d.querySelector('[data-yes]').onclick = () => { answer = true; d.close(); };
    document.body.appendChild(d); d.showModal();
  });
}
export const askUser = q => open(q);                                   // resolves true for yes, false for no or Esc
export const tellUser = (title, text) => open({ title, text, yes: 'OK' });
