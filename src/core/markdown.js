/**
 * Markdown заметок: то же подмножество, что во «Втором мозге», —
 * заголовки, списки, **жирный**, *курсив*, `код`, блоки кода и ссылки
 * на другие заметки [[Название]]. Плюс то, из чего состоят итоги ИИ-офиса:
 * ссылки на сайты, таблицы, цитаты и черта ---.
 *
 * Каждый кусок текста сначала экранируется и только потом размечается.
 * Поэтому HTML, вписанный в заметку или привезённый в импортированном
 * файле, остаётся текстом и не выполняется на странице.
 */
import { esc } from './ui.js';

/** Заглушки для уже готовых кусков: в экранированном тексте таких символов нет. */
const SLOT = /\u0001(\d+)\u0001/g;

// Адрес сайта ищем в уже экранированном тексте. Из сущностей в нём бывает только &amp;,
// а &quot;, &lt; и прочие адрес заканчивают: кавычка не выйдет из атрибута href.
// Кавычки-ёлочки и квадратные скобки — тоже конец адреса: «https://example.com».
// Круглые скобки — только парные, как в адресах Википедии: …/Foo_(bar)
const URL_CHAR = '(?:[^\\s&()\\[\\]«»“”„\\u0001]|&amp;)';
const URL_RE = `https?:\\/\\/(?:${URL_CHAR}|\\(${URL_CHAR}*\\))+`;
// [текст](адрес) и <адрес>. Схема только http(s): javascript: и прочие остаются текстом
const WEB_LINK = new RegExp(`\\[([^[\\]\\n\\u0001]+)\\]\\((${URL_RE})\\)|&lt;(${URL_RE})&gt;`, 'gi');
const BARE_URL = new RegExp(URL_RE, 'gi');

function emphasis(text) {
  // Без просмотра назад (?<=…): старый Safari на iPhone не разобрал бы весь модуль
  return text
    .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(\S(?:.*?\S)?)\*/g, '<em>$1</em>');
}

const anchor = (href, label) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;

/** Точка или звёздочки сразу после адреса — уже текст: «см. https://example.com.» */
function splitUrl(url) {
  let end = url.length;
  for (;;) {
    const head = url.slice(0, end);
    if (head.endsWith('&amp;')) end -= 5;
    else if (/[.,;:!?*]$/.test(head)) end -= 1;
    else break;
  }
  return [url.slice(0, end), url.slice(end)];
}

function inlineText(raw, linkExists) {
  const slots = [];
  const keep = (html) => `\u0001${slots.push(html) - 1}\u0001`;

  let text = esc(String(raw).replace(/\u0001/g, ''));
  // Ссылки на заметки прячем до разметки, чтобы звёздочки в названии не ломали кнопку
  text = text.replace(/\[\[([^[\]\n]+)\]\]/g, (match, name) => {
    const title = name.trim();
    if (!title) return match;
    const exists = linkExists(title);
    return keep(`<button type="button" class="note-link${exists ? '' : ' note-link--missing'}" data-note-link="${title}"${exists ? '' : ` title="Создать заметку «${title}»"`}>${title}</button>`);
  });
  // Ссылки на сайты — тоже: звёздочки в адресе не должны стать курсивом
  text = text.replace(WEB_LINK, (match, label, href, bare) => keep(bare ? anchor(bare, bare) : anchor(href, emphasis(label))));
  text = text.replace(BARE_URL, (match) => {
    const [href, tail] = splitUrl(match);
    return /^https?:\/\/./i.test(href) ? keep(anchor(href, href)) + tail : match;
  });
  return emphasis(text).replace(SLOT, (_, index) => slots[index]);
}

function inline(raw, linkExists) {
  // Нечётные куски — `код`: внутри него ничего не размечаем
  return String(raw)
    .split(/(`[^`\n]+`)/g)
    .map((part, index) => (index % 2 ? `<code>${esc(part.slice(1, -1))}</code>` : inlineText(part, linkExists)))
    .join('');
}

/** Ячейки строки таблицы. \| внутри ячейки — сама черта, а не граница. */
function tableCells(line) {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  return row
    .replace(/\\\|/g, '\u0002')
    .split('|')
    .map((cell) => cell.replace(/\u0002/g, '|').trim());
}

/** Строка-разделитель под шапкой таблицы: |---|:---:|---:| */
function tableAlign(line) {
  if (!line?.includes('|')) return null;
  const cells = tableCells(line);
  if (!cells.every((cell) => /^:?-+:?$/.test(cell))) return null;
  return cells.map((cell) => (cell.endsWith(':') ? (cell.startsWith(':') ? 'md-center' : 'md-right') : ''));
}

function renderTable(head, align, rows, linkExists) {
  const cell = (tag, text, index) => {
    const cls = align[index] ? ` class="${align[index]}"` : '';
    return `<${tag}${cls}>${inline(text, linkExists)}</${tag}>`;
  };
  // Строка короче шапки дополняется пустыми ячейками, лишние ячейки отбрасываются
  const row = (cells, tag) => `<tr>${head.map((_, index) => cell(tag, cells[index] ?? '', index)).join('')}</tr>`;
  return `<div class="note-table"><table><thead>${row(head, 'th')}</thead>${
    rows.length ? `<tbody>${rows.map((cells) => row(cells, 'td')).join('')}</tbody>` : ''
  }</table></div>`;
}

const HEADING = /^(#{1,6})\s+(.+)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const FENCE = /^\s*```/;
const RULE = /^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const QUOTE = /^\s*>\s?(.*)$/;
/** Глубже цитаты внутри цитат показываются текстом: бесконечные >>>> не уронят страницу. */
const MAX_QUOTE_DEPTH = 4;

/**
 * @param {string} text Текст заметки.
 * @param {{ linkExists?: (title: string) => boolean }} [options]
 *   linkExists отличает ссылку на готовую заметку от ссылки, по которой
 *   заметку только предстоит создать.
 */
export function renderMarkdown(text, { linkExists = () => true } = {}) {
  return renderBlocks(String(text ?? '').replace(/\r\n?/g, '\n').split('\n'), linkExists, 0);
}

function renderBlocks(lines, linkExists, depth) {
  const out = [];
  let paragraph = [];

  const flush = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map((line) => inline(line, linkExists)).join('<br>')}</p>`);
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (FENCE.test(line)) {
      flush();
      const code = [];
      for (i += 1; i < lines.length && !FENCE.test(lines[i]); i += 1) code.push(lines[i]);
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      flush();
      // # в заметке — подзаголовок страницы: главный заголовок у неё уже есть
      const level = Math.min(heading[1].length + 1, 6);
      out.push(`<h${level}>${inline(heading[2], linkExists)}</h${level}>`);
      continue;
    }

    // Раньше списков: «* * *» — черта, а не пункт
    if (RULE.test(line)) {
      flush();
      out.push('<hr>');
      continue;
    }

    const align = line.includes('|') ? tableAlign(lines[i + 1]) : null;
    const head = align && tableCells(line);
    if (head && head.length === align.length) {
      flush();
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i += 1) rows.push(tableCells(lines[i]));
      i -= 1;
      out.push(renderTable(head, align, rows, linkExists));
      continue;
    }

    if (depth < MAX_QUOTE_DEPTH && QUOTE.test(line)) {
      flush();
      const quoted = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i += 1) quoted.push(lines[i].match(QUOTE)[1]);
      i -= 1;
      out.push(`<blockquote>${renderBlocks(quoted, linkExists, depth + 1)}</blockquote>`);
      continue;
    }

    const list = BULLET.test(line) ? { tag: 'ul', pattern: BULLET } : NUMBERED.test(line) ? { tag: 'ol', pattern: NUMBERED } : null;
    if (list) {
      flush();
      const items = [];
      for (; i < lines.length && list.pattern.test(lines[i]); i += 1) {
        items.push(`<li>${inline(lines[i].match(list.pattern)[1], linkExists)}</li>`);
      }
      i -= 1;
      out.push(`<${list.tag}>${items.join('')}</${list.tag}>`);
      continue;
    }

    if (!line.trim()) flush();
    else paragraph.push(line);
  }
  flush();
  return out.join('');
}
