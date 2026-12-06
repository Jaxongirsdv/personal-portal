/**
 * Markdown заметок.
 *
 * Главное требование — безопасность: заметка может прийти из чужого файла,
 * и никакой HTML из неё не должен стать разметкой страницы.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { renderMarkdown } from '../src/core/markdown.js';

test('HTML из заметки остаётся текстом', () => {
  const html = renderMarkdown('<img src=x onerror="alert(1)"> **<script>alert(2)</script>**');

  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
  assert.ok(html.includes('<strong>&lt;script&gt;alert(2)&lt;/script&gt;</strong>'));
});

test('название в ссылке не может вырваться из атрибута', () => {
  const html = renderMarkdown('[[x" onclick="alert(1)]] [[<b>жирно</b>]]');

  assert.ok(!html.includes('onclick="alert'));
  assert.ok(html.includes('data-note-link="x&quot; onclick=&quot;alert(1)"'));
  assert.ok(!html.includes('<b>'));
});

test('заголовки становятся подзаголовками: главный заголовок у страницы свой', () => {
  assert.equal(renderMarkdown('# Один\n## Два\n### Три'), '<h2>Один</h2><h3>Два</h3><h4>Три</h4>');
});

test('абзацы, переносы строк и списки', () => {
  assert.equal(renderMarkdown('строка 1\nстрока 2\n\nабзац'), '<p>строка 1<br>строка 2</p><p>абзац</p>');
  assert.equal(renderMarkdown('- раз\n* два\nтекст'), '<ul><li>раз</li><li>два</li></ul><p>текст</p>');
  assert.equal(renderMarkdown('1. раз\n2) два'), '<ol><li>раз</li><li>два</li></ol>');
});

test('жирный и курсив, но не звёздочки с пробелами', () => {
  assert.equal(renderMarkdown('**жирный** и *курсив*'), '<p><strong>жирный</strong> и <em>курсив</em></p>');
  assert.equal(renderMarkdown('2 * 3 * 4'), '<p>2 * 3 * 4</p>');
});

test('внутри кода ничего не размечается', () => {
  assert.equal(renderMarkdown('`**не жирный** [[не ссылка]]`'), '<p><code>**не жирный** [[не ссылка]]</code></p>');
  assert.equal(
    renderMarkdown('```js\nconst a = "<b>";\n# не заголовок\n```\nпосле'),
    '<pre><code>const a = &quot;&lt;b&gt;&quot;;\n# не заголовок</code></pre><p>после</p>',
  );
});

test('ссылка на заметку — кнопка; на несуществующую — с подсказкой «создать»', () => {
  const exists = (title) => title === 'Есть';
  const html = renderMarkdown('[[Есть]] и [[Нет]]', { linkExists: exists });

  assert.ok(html.includes('<button type="button" class="note-link" data-note-link="Есть">Есть</button>'));
  assert.ok(html.includes('class="note-link note-link--missing" data-note-link="Нет" title="Создать заметку «Нет»"'));
});

test('звёздочки в названии ссылки не ломают кнопку', () => {
  const html = renderMarkdown('[[**Важное**]]');
  assert.ok(html.includes('data-note-link="**Важное**">**Важное**</button>'));
});

const link = (href, label = href) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;

test('ссылка на сайт открывается в новой вкладке', () => {
  assert.equal(
    renderMarkdown('[Пример](https://example.com/a?b=1&c=2) и [**жирная**](http://x.org)'),
    `<p>${link('https://example.com/a?b=1&amp;c=2', 'Пример')} и ${link('http://x.org', '<strong>жирная</strong>')}</p>`,
  );
});

test('голый адрес — тоже ссылка, а точка и скобки вокруг него — текст', () => {
  assert.equal(renderMarkdown('см. https://example.com/raw.'), `<p>см. ${link('https://example.com/raw')}.</p>`);
  assert.equal(renderMarkdown('(https://example.com)'), `<p>(${link('https://example.com')})</p>`);
  assert.equal(renderMarkdown('«https://example.com»'), `<p>«${link('https://example.com')}»</p>`);
  assert.equal(renderMarkdown('<https://example.com>'), `<p>${link('https://example.com')}</p>`);
  assert.equal(
    renderMarkdown('https://ru.wikipedia.org/wiki/Тест_(значения)'),
    `<p>${link('https://ru.wikipedia.org/wiki/Тест_(значения)')}</p>`,
  );
});

test('звёздочки вокруг адреса — жирный, а внутри адреса — часть адреса', () => {
  assert.equal(renderMarkdown('**https://x.com**'), `<p><strong>${link('https://x.com')}</strong></p>`);
  assert.equal(renderMarkdown('https://x.com/*a*b'), `<p>${link('https://x.com/*a*b')}</p>`);
});

test('ссылки только на сайты: javascript: и кавычка в адресе не проходят', () => {
  const html = renderMarkdown('[x](javascript:alert(1)) [y](https://a"onclick="alert(1)) https://b.com/"onmouseover="alert(2)');

  assert.ok(html.includes('[x](javascript:alert(1))'));
  assert.ok(!html.includes('href="javascript'));
  assert.ok(!html.includes('onclick="'));
  assert.ok(!html.includes('onmouseover="'));
});

test('адрес внутри кода остаётся кодом', () => {
  assert.equal(renderMarkdown('`https://x.com`'), '<p><code>https://x.com</code></p>');
});

test('таблица: шапка, выравнивание, разметка и \\| в ячейках', () => {
  const text = [
    '| Тариф | Цена, $ | Итог |',
    '|:---|---:|:-:|',
    '| **Базовый** | 10 | [есть](https://x.com) |',
    '| Про \\| плюс | 25 |',
    '| Лишняя | 1 | 2 | 3 |',
  ].join('\n');

  assert.equal(
    renderMarkdown(text),
    '<div class="note-table"><table>'
      + '<thead><tr><th>Тариф</th><th class="md-right">Цена, $</th><th class="md-center">Итог</th></tr></thead>'
      + '<tbody>'
      + `<tr><td><strong>Базовый</strong></td><td class="md-right">10</td><td class="md-center">${link('https://x.com', 'есть')}</td></tr>`
      + '<tr><td>Про | плюс</td><td class="md-right">25</td><td class="md-center"></td></tr>'
      + '<tr><td>Лишняя</td><td class="md-right">1</td><td class="md-center">2</td></tr>'
      + '</tbody></table></div>',
  );
});

test('без строки-разделителя черта | — просто текст', () => {
  assert.equal(renderMarkdown('a | b\nc | d'), '<p>a | b<br>c | d</p>');
  // В шапке две ячейки, в разделителе одна — тоже не таблица
  assert.equal(renderMarkdown('| a | b |\n|---|'), '<p>| a | b |<br>|---|</p>');
  assert.equal(renderMarkdown('| a |\n|---|'), '<div class="note-table"><table><thead><tr><th>a</th></tr></thead></table></div>');
});

test('---, *** и * * * — черта, а не список', () => {
  assert.equal(renderMarkdown('до\n\n---\n\nпосле'), '<p>до</p><hr><p>после</p>');
  assert.equal(renderMarkdown('***\n* * *\n___'), '<hr><hr><hr>');
  assert.equal(renderMarkdown('- пункт'), '<ul><li>пункт</li></ul>');
});

test('цитата: внутри работает обычная разметка', () => {
  assert.equal(
    renderMarkdown('> **Важно:** проверить\n> - пункт\n>\n> > вложенная\n\nпосле'),
    '<blockquote><p><strong>Важно:</strong> проверить</p><ul><li>пункт</li></ul>'
      + '<blockquote><p>вложенная</p></blockquote></blockquote><p>после</p>',
  );
});

test('тысячи вложенных цитат не роняют страницу', () => {
  const html = renderMarkdown(`${'>'.repeat(5000)} текст`);
  assert.equal(html.match(/<blockquote>/g).length, 4);
  assert.ok(html.endsWith('текст</p></blockquote></blockquote></blockquote></blockquote>'));
});

test('заголовки глубже ### тоже заголовки', () => {
  assert.equal(renderMarkdown('#### Четыре\n###### Шесть\n####### семь'), '<h5>Четыре</h5><h6>Шесть</h6><p>####### семь</p>');
});

test('итог ИИ-офиса в заметке: таблица, ссылки и черта', () => {
  const html = renderMarkdown([
    '## Сравнение',
    '',
    '| CRM | Цена в год |',
    '|---|---:|',
    '| Первая | $100 |',
    '',
    'Источник: [сайт](https://example.com/specs)',
    '',
    '---',
    '',
    'Итог ИИ-офиса от 06.12.2026.',
  ].join('\n'));

  assert.ok(html.includes('<td class="md-right">$100</td>'));
  assert.ok(html.includes(link('https://example.com/specs', 'сайт')));
  assert.ok(html.includes('<hr><p>Итог ИИ-офиса от 06.12.2026.</p>'));
});

test('пустой текст — пустая разметка', () => {
  assert.equal(renderMarkdown(''), '');
  assert.equal(renderMarkdown(null), '');
  assert.equal(renderMarkdown('\n\n'), '');
});
