/**
 * Каркас портала: главное меню и меню английского.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { APPS } from '../src/core/apps.js';
import { NAV } from '../src/core/navigation.js';
import { renderEnglishNav, renderMainMenu } from '../src/core/shell.js';

const buttons = (html, cls) => [...html.matchAll(new RegExp(`<button class="${cls}[^"]*"[^>]*>`, 'g'))].map((match) => match[0]);
const current = (tags) => tags.filter((tag) => tag.includes('aria-current="page"'));

test('главное меню: разделы и настройки, текущий пункт отмечен один', () => {
  const tags = buttons(renderMainMenu({ activeApp: 'settings', activeProgram: 'foundation' }), 'nav-item');

  assert.equal(tags.length, APPS.length + 1);
  assert.ok(tags.at(-1).includes('data-nav="settings"'));
  assert.equal(current(tags).length, 1);
  assert.ok(current(tags)[0].includes('data-nav="settings"'));
});

test('английский в меню всегда открывается на «Сегодня»', () => {
  const nav = (program) => renderMainMenu({ activeApp: 'settings', activeProgram: program });
  assert.ok(nav('exam').includes('data-nav="dashboard"'));
  assert.ok(nav('foundation').includes('data-nav="dashboard"'));
});

test('число карточек к повторению видно у английского из любого раздела', () => {
  const html = renderMainMenu({ activeApp: 'settings', activeProgram: 'foundation', due: 12 });
  const english = html.slice(html.indexOf('data-nav="dashboard"'), html.indexOf('data-nav="settings"'));

  assert.ok(english.includes('<span class="badge">12</span>'));
  assert.ok(!renderMainMenu({ activeApp: 'settings', activeProgram: 'foundation' }).includes('class="badge"'));
});

test('экраны экзамена B2 живут внутри «Курса»', () => {
  const base = buttons(renderEnglishNav({ routeName: 'vocab', activeProgram: 'foundation' }), 'subnav__tab');
  const exam = buttons(renderEnglishNav({ routeName: 'exam-skills', activeProgram: 'exam' }), 'subnav__tab');

  assert.deepEqual(base.map((tag) => tag.match(/data-nav="([^"]+)"/)[1]), NAV.map((item) => item.id));
  assert.deepEqual(exam.map((tag) => tag.match(/data-nav="([^"]+)"/)[1]), NAV.map((item) => item.id));
  assert.ok(current(base)[0].includes('data-nav="vocab"'));
  assert.ok(current(exam)[0].includes('data-nav="roadmap"'));
});

test('вложенный экран подсвечивает свою вкладку и показывает режимы раздела', () => {
  const html = renderEnglishNav({ routeName: 'listening', activeProgram: 'foundation' });

  assert.ok(!buttons(html, 'subnav__tab').some((tag) => tag.includes('data-nav="review"')), '«Практики» в меню нет');
  const lesson = renderEnglishNav({ routeName: 'practice', activeProgram: 'foundation' });
  assert.ok(current(buttons(lesson, 'subnav__tab'))[0].includes('data-nav="roadmap"'), 'практика урока — часть курса');
  assert.ok(html.includes('class="section-tabs"'));
  assert.ok(html.includes('<button class="section-tab active" data-nav="listening">'));
  assert.ok(!renderEnglishNav({ routeName: 'vocab', activeProgram: 'foundation' }).includes('section-tabs'));
});

test('переключателя программ больше нет', () => {
  const html = renderEnglishNav({ routeName: 'exam', activeProgram: 'exam' });

  assert.ok(!html.includes('data-program'));
});

test('встроенные пункты меню рисуются SVG-иконками из общего набора', () => {
  const english = renderEnglishNav({ routeName: 'dashboard', activeProgram: 'foundation' });
  const main = renderMainMenu({ activeApp: 'english', activeProgram: 'foundation' });

  assert.equal((english.match(/<svg class="icon"/g) || []).length, NAV.length);
  assert.equal((main.match(/<svg class="icon"/g) || []).length, APPS.length + 1);
  assert.ok(!english.includes('📖'), 'эмодзи в меню больше нет');
});
