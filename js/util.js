export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
export const pct = (a, b) => b ? Math.round(100 * a / b) : 0;

// Tiny markdown: headings, lists, tables, code blocks, inline code, bold, tips.
export function md(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  let out = '', i = 0;
  const inline = t => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('```')) {
      let code = ''; i++;
      while (i < lines.length && !lines[i].startsWith('```')) code += lines[i++] + '\n';
      out += `<pre>${esc(code.replace(/\n$/, ''))}</pre>`; i++; continue;
    }
    if (/^#{1,4} /.test(l)) { const n = l.match(/^#+/)[0].length + 1; out += `<h${n}>${inline(l.replace(/^#+ /, ''))}</h${n}>`; i++; continue; }
    if (l.startsWith('> ')) { out += `<div class="tip">${inline(l.slice(2))}</div>`; i++; continue; }
    if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      out += '<table>';
      rows.forEach((r, k) => {
        if (k === 1 && /^[\s|:-]+$/.test(r)) return;
        const tag = k === 0 ? 'th' : 'td';
        out += '<tr>' + cells(r).map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>';
      });
      out += '</table>'; continue;
    }
    if (/^\s*[-*] /.test(l) || /^\s*\d+\. /.test(l)) {
      const ordered = /^\s*\d+\. /.test(l);
      out += ordered ? '<ol>' : '<ul>';
      while (i < lines.length && (/^\s*[-*] /.test(lines[i]) || /^\s*\d+\. /.test(lines[i])))
        out += `<li>${inline(lines[i++].replace(/^\s*([-*]|\d+\.) /, ''))}</li>`;
      out += ordered ? '</ol>' : '</ul>'; continue;
    }
    if (!l.trim()) { i++; continue; }
    let p = l; i++;
    while (i < lines.length && lines[i].trim() && !/^(#|```|\||> |\s*[-*] |\s*\d+\. )/.test(lines[i])) p += ' ' + lines[i++];
    out += `<p>${inline(p)}</p>`;
  }
  return out;
}
