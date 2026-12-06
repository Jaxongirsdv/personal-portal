// Небольшой безопасный рендерер Markdown: заголовки, списки, таблицы, код, цитаты, жирный/курсив, ссылки.

// Кавычки тоже: иначе ссылка из ответа агента вроде [x](https://a"onclick="…) вышла бы из атрибута href.
// Внутри портала это доступ к его данным — токену синхронизации и ключам в браузере
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function inline(s) {
  s = esc(s);
  // Код и экранированные символы (\*, \_ …) прячем в заглушки, чтобы разметка ниже их не трогала
  const kept = [];
  const hold = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  s = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${c}</code>`));
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!|~])/g, (_, c) => hold(c));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // Голые ссылки (кроме тех, что уже стали <a>): точку или запятую в конце оставляем снаружи
  s = s.replace(/(^|[^"'>=\w])(https?:\/\/[^\s<\u0000]+?)([.,;:!?)]*)(?=\s|$|<|\u0000)/g,
    '$1<a href="$2" target="_blank" rel="noopener">$2</a>$3');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[+i]);
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function md(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) {
      const n = m[1].length;
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
      const head = cells(l);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<div class="tbl"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') +
        '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
        '</tbody></table></div>');
      continue;
    }
    if (/^\s*>/.test(l)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${md(buf.join('\n'))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      // Список (с вложенностью по отступу)
      const items = [];
      while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        items.push(lines[i++]);
      }
      out.push(list(items));
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*>|\s*([-*+]|\d+[.)])\s+|\s*\|.*\|\s*$)/.test(lines[i])) buf.push(lines[i++]);
    if (!buf.length) buf.push(lines[i++]);
    out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
}

function list(items) {
  const indent = (s) => s.match(/^\s*/)[0].length;
  const base = indent(items[0]);
  const ordered = /^\s*\d+[.)]/.test(items[0]);
  let html = ordered ? '<ol>' : '<ul>';
  let k = 0;
  while (k < items.length) {
    const text = items[k].replace(/^\s*([-*+]|\d+[.)])\s+/, '');
    k++;
    const sub = [];
    while (k < items.length && indent(items[k]) > base) sub.push(items[k++]);
    const subHtml = sub.length && /^\s*([-*+]|\d+[.)])\s+/.test(sub[0]) ? list(sub) : sub.map((s) => '<br>' + inline(s.trim())).join('');
    html += `<li>${inline(text)}${subHtml}</li>`;
  }
  return html + (ordered ? '</ol>' : '</ul>');
}
