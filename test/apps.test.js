/**
 * Разделы портала.
 *
 * Главное здесь — английский не заметил переезда: все его экраны и старые
 * адреса остаются английскими, а экраны портала не трогают выбранную
 * программу обучения. И в меню нет разделов, которые ещё не работают.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { APPS, PORTAL_ROUTES, SETTINGS, appById, appForRoute, appHome } from '../src/core/apps.js';
import { EXAM_NAV, NAV, programForRoute, routeFromHash, routeHash } from '../src/core/navigation.js';

test('в меню только работающие разделы: встроенный — одна «Учительская»', () => {
  // Внутреннее имя прежнее: на нём держатся адреса и сохранённый прогресс
  assert.deepEqual(APPS.map((app) => [app.id, app.label]), [['english', 'Учительская']]);
  assert.deepEqual(PORTAL_ROUTES, ['settings']);
});

test('все экраны английского остаются в английском', () => {
  const nested = ['lesson', 'milestone', 'reading', 'dialogue', 'pronounce', 'listening', 'writing', 'b2-mock', 'b2-full-mock', 'b2-speaking'];
  for (const name of [...NAV, ...EXAM_NAV].map((item) => item.id).concat(nested)) {
    assert.equal(appForRoute(name), 'english', name);
  }
});

test('у экранов портала короткие адреса, старые адреса открывают то же, что раньше', () => {
  for (const id of PORTAL_ROUTES) {
    assert.equal(appForRoute(id), id);
    assert.equal(routeHash(id), `#/${id}`);
    assert.deepEqual(routeFromHash(`#/${id}`), { name: id, param: null });
  }
  assert.deepEqual(routeFromHash('#/foundation/today'), { name: 'dashboard', param: null });
  assert.deepEqual(routeFromHash('#/foundation/lesson:a1-u2-l3'), { name: 'lesson', param: 'a1-u2-l3' });
  assert.deepEqual(routeFromHash('#/exam/today'), { name: 'exam', param: null });
});

test('убранные разделы и старые закладки на них ведут в английский, а не на пустой экран', () => {
  // На GitHub Pages и телефоне нет разделов с компьютера: их адреса тоже ведут в английский
  for (const hash of ['#/home', '#/notes', '#/notes:n_abc12', '#/tasks', '#/office', '#/office:tasks', '#/classroom', '#/center']) {
    assert.deepEqual(routeFromHash(hash), { name: 'dashboard', param: null }, hash);
    assert.deepEqual(routeFromHash(hash, 'exam'), { name: 'exam', param: null }, hash);
  }
});

test('экраны портала не переключают программу английского', () => {
  for (const id of PORTAL_ROUTES) {
    assert.equal(programForRoute(id, 'exam'), 'exam', id);
    assert.equal(programForRoute(id, 'foundation'), 'foundation', id);
  }
  // Экзамен B2 — финальный блок курса, отдельной программы больше нет
  assert.equal(programForRoute('b2-reading', 'foundation'), 'foundation');
  assert.equal(programForRoute('dashboard', 'exam'), 'foundation');
});

test('пункт английского всегда ведёт на «Сегодня»', () => {
  assert.equal(appHome('english', 'exam'), 'dashboard');
  assert.equal(appHome('english', 'foundation'), 'dashboard');
  assert.equal(appHome('english'), 'dashboard');
  assert.equal(appHome('settings', 'exam'), 'settings');
  assert.equal(appHome('nonexistent', 'exam'), 'dashboard');
  assert.equal(appById('settings'), SETTINGS);
  assert.equal(appById('nonexistent').id, 'english');
});
