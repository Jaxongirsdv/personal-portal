/**
 * Каркас портала: главное меню и меню английского.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { APPS } from '../src/core/apps.js';
import { NAV } from '../src/core/navigation.js';
import { renderEnglishNav, renderEnglishTabs, renderMainMenu } from '../src/core/shell.js';

const buttons = (html, cls) => [...html.matchAll(new RegExp(`<button class="${cls}[^"]*"[^>]*>`, 'g'))].map((match) => match[0]);
const current = (tags) => tags.filter((tag) => tag.includes('aria-current="page"'));

test('главное меню: при одном разделе — только настройки, без лишней кнопки', () => {
  const tags = buttons(renderMainMenu({ activeApp: 'settings', activeProgram: 'foundation' }), 'nav-item');

  assert.equal(APPS.length, 1);
  assert.equal(tags.length, 1, 'кнопки «Учительская» нет: переключать нечего');
  assert.ok(tags[0].includes('data-nav="settings"'));
  assert.equal(current(tags).length, 1);
});

test('число карточек к повторению видно на «Сегодня»', () => {
  const html = renderEnglishTabs({ routeName: 'vocab', activeProgram: 'foundation', due: 12 });
  const today = html.slice(html.indexOf('data-nav="dashboard"'), html.indexOf('data-nav="roadmap"'));

  assert.ok(today.includes('<span class="badge">12</span>'));
  assert.ok(!renderEnglishTabs({ routeName: 'vocab', activeProgram: 'foundation' }).includes('class="badge"'));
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
  assert.equal((main.match(/<svg class="icon"/g) || []).length, 1, 'одна иконка — настройки');
  assert.ok(!english.includes('📖'), 'эмодзи в меню больше нет');
});

test('у каждой кнопки шапки есть имя, даже когда видна только иконка', () => {
  const html = renderMainMenu({ activeApp: 'settings', activeProgram: 'foundation' });
  for (const tag of buttons(html, 'nav-item')) assert.match(tag, /aria-label="[^"]+"/);
  const tabs = renderEnglishTabs({ routeName: 'dashboard', activeProgram: 'foundation' });
  for (const label of NAV.map((item) => item.label)) assert.ok(tabs.includes(`<span>${label}</span>`), label);
});
