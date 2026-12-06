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

test('пустой текст — пустая разметка', () => {
  assert.equal(renderMarkdown(''), '');
  assert.equal(renderMarkdown(null), '');
  assert.equal(renderMarkdown('\n\n'), '');
});
