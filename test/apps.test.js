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

test('в меню только работающие разделы, «Сегодня» — первым', () => {
  const ids = APPS.map((app) => app.id);

  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ['home', 'english', 'notes']);
  assert.ok(!ids.includes('tasks') && !ids.includes('office'));
  assert.deepEqual(PORTAL_ROUTES, ['home', 'notes', 'settings']);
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
  assert.deepEqual(routeFromHash('#/notes:n_abc12'), { name: 'notes', param: 'n_abc12' });
  assert.deepEqual(routeFromHash('#/foundation/today'), { name: 'dashboard', param: null });
  assert.deepEqual(routeFromHash('#/foundation/lesson:a1-u2-l3'), { name: 'lesson', param: 'a1-u2-l3' });
  assert.deepEqual(routeFromHash('#/exam/today'), { name: 'exam', param: null });
});

test('убранные из меню разделы ведут на «Сегодня», а не на пустой экран', () => {
  assert.deepEqual(routeFromHash('#/tasks'), { name: 'home', param: null });
  assert.deepEqual(routeFromHash('#/office'), { name: 'home', param: null });
});

test('экраны портала не переключают программу английского', () => {
  for (const id of PORTAL_ROUTES) {
    assert.equal(programForRoute(id, 'exam'), 'exam', id);
    assert.equal(programForRoute(id, 'foundation'), 'foundation', id);
  }
  // Свои экраны английского переключают программу, как и раньше
  assert.equal(programForRoute('b2-reading', 'foundation'), 'exam');
  assert.equal(programForRoute('dashboard', 'exam'), 'foundation');
});

test('пункт английского возвращает в последнюю программу', () => {
  assert.equal(appHome('english', 'exam'), 'exam');
  assert.equal(appHome('english', 'foundation'), 'dashboard');
  assert.equal(appHome('english'), 'dashboard');
  assert.equal(appHome('notes', 'exam'), 'notes');
  assert.equal(appHome('settings'), 'settings');
  assert.equal(appHome('nonexistent'), 'home');
  assert.equal(appById('settings'), SETTINGS);
  assert.equal(appById('nonexistent').id, 'home');
});
