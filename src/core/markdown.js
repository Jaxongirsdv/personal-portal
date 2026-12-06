/**
 * Markdown заметок: то же подмножество, что во «Втором мозге», —
 * заголовки, списки, **жирный**, *курсив*, `код`, блоки кода и ссылки
 * на другие заметки [[Название]].
 *
 * Каждый кусок текста сначала экранируется и только потом размечается.
 * Поэтому HTML, вписанный в заметку или привезённый в импортированном
 * файле, остаётся текстом и не выполняется на странице.
 */
import { esc } from './ui.js';

/** Заглушки для уже готовых кусков: в экранированном тексте таких символов нет. */
const SLOT = /\u0001(\d+)\u0001/g;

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
  // Без просмотра назад (?<=…): старый Safari на iPhone не разобрал бы весь модуль
  text = text
    .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(\S(?:.*?\S)?)\*/g, '<em>$1</em>');
  return text.replace(SLOT, (_, index) => slots[index]);
}

function inline(raw, linkExists) {
  // Нечётные куски — `код`: внутри него ничего не размечаем
  return String(raw)
    .split(/(`[^`\n]+`)/g)
    .map((part, index) => (index % 2 ? `<code>${esc(part.slice(1, -1))}</code>` : inlineText(part, linkExists)))
    .join('');
}

const HEADING = /^(#{1,3})\s+(.+)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const FENCE = /^\s*```/;

/**
 * @param {string} text Текст заметки.
 * @param {{ linkExists?: (title: string) => boolean }} [options]
 *   linkExists отличает ссылку на готовую заметку от ссылки, по которой
 *   заметку только предстоит создать.
 */
export function renderMarkdown(text, { linkExists = () => true } = {}) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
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
      const level = heading[1].length + 1;
      out.push(`<h${level}>${inline(heading[2], linkExists)}</h${level}>`);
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
