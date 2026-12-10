// Private question bank (laptop app / classmate copy only). Loaded with a <script> tag so it also works from file://.
// Returns [] where it isn't present (e.g. the public website).
let cache;
export async function loadExtra() {
  if (cache !== undefined) return cache;
  cache = await new Promise(res => {
    const s = document.createElement('script');
    s.src = 'private-content/questions.js';
    s.onload = () => res((window.__extraQuestions || []).map(q => ({ type: 's', ...q })));
    s.onerror = () => { s.remove(); res([]); };
    document.head.appendChild(s);
  });
  return cache;
}
export const extraLoaded = () => cache || [];
