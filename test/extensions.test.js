/**
 * Разделы с этого компьютера (ИИ-офис).
 *
 * Главное здесь — портал на GitHub Pages и на телефоне остаётся прежним:
 * код офиса там даже не загружается. А раздел с компьютера не может ни
 * подменить встроенный экран, ни уронить портал.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const { isLocalHost, registerSection, extensionLessonLinks, extensionSections, extensionSection, resetExtensions, loadExtensions } = await import(
  '../src/core/extensions.js'
);
const { EXAM_NAV, isBuiltInRoute, navigationForProgram, primarySection, programForRoute, routeFromHash, routeHash } = await import(
  '../src/core/navigation.js'
);
const { APPS, appForRoute, appHome, menuApps } = await import('../src/core/apps.js');
const { renderEnglishNav, renderMainMenu } = await import('../src/core/shell.js');
const { renderRoute } = await import('../src/core/render-route.js');

const office = (fields = {}) => ({ id: 'office', icon: '🤖', label: 'ИИ-офис', render: () => '<p>офис</p>', ...fields });
const reserved = { reserved: isBuiltInRoute };

/** console.error на время теста: сломанный раздел пишет туда, а вывод тестов засорять незачем. */
function captureErrors() {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args);
  return { errors, restore: () => { console.error = original; } };
}

test('разделы ищутся только когда портал открыт с этого компьютера', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]', 'LOCALHOST']) assert.equal(isLocalHost(host), true, host);
  for (const host of ['user.github.io', '192.168.1.5', 'localhost.evil.com', '', undefined]) assert.equal(isLocalHost(host), false, String(host));
});

test('на GitHub Pages файл разделов даже не загружается', async () => {
  resetExtensions();
  let loaded = false;
  const ok = await loadExtensions({ hostname: 'user.github.io', api: {}, load: async () => { loaded = true; } });

  assert.equal(ok, false);
  assert.equal(loaded, false);
});

test('раздел подключается: модуль получает api портала и регистрирует себя', async () => {
  resetExtensions();
  const api = { registerSection: (section) => registerSection(section, reserved) };
  let seen = null;
  const ok = await loadExtensions({
    hostname: 'localhost',
    api,
    load: async () => ({ default: (portal) => { seen = portal; portal.registerSection(office()); } }),
  });

  assert.equal(ok, true);
  assert.equal(seen, api);
  assert.deepEqual(extensionSections().map((s) => s.id), ['office']);
});

test('нет файла, нет register() или раздел сломан — портал открывается как обычно', async () => {
  resetExtensions();
  const { errors, restore } = captureErrors();
  try {
    const missing = await loadExtensions({ hostname: 'localhost', api: {}, load: async () => { throw new TypeError('404'); } });
    const empty = await loadExtensions({ hostname: 'localhost', api: {}, load: async () => ({}) });
    const broken = await loadExtensions({
      hostname: 'localhost',
        api: {},
      load: async () => ({ default: () => { throw new Error('сломан'); } }),
    });

    assert.deepEqual([missing, empty, broken], [false, false, false]);
    assert.equal(errors.length, 1, 'молчит только отсутствие файла, поломка видна в консоли');
    assert.deepEqual(extensionSections(), []);
  } finally {
    restore();
  }
});

test('завис сервер — портал не ждёт его дольше отведённого', async () => {
  resetExtensions();
  const started = Date.now();
  const ok = await loadExtensions({ hostname: 'localhost', api: {}, load: () => new Promise(() => {}), timeout: 30 });

  assert.equal(ok, false);
  assert.ok(Date.now() - started < 1000);
});

test('встроенные экраны и чужие имена разделу не достаются', () => {
  resetExtensions();
  for (const id of ['settings', 'english', 'dashboard', 'lesson', 'exam']) {
    assert.throws(() => registerSection(office({ id }), reserved), /не подключить/, id);
  }
  for (const id of ['Office', 'a', '1office', 'with space', 'x'.repeat(25), '__proto__', '']) {
    assert.throws(() => registerSection(office({ id }), reserved), /не подключить/, id);
  }
  assert.throws(() => registerSection(office({ render: '<p>не функция</p>' }), reserved), /render/);

  registerSection(office(), reserved);
  assert.throws(() => registerSection(office(), reserved), /не подключить/, 'второй раз то же имя не занять');
});

test('раздел хранится копией: поздние правки исходного объекта ничего не меняют', () => {
  resetExtensions();
  const source = office({ mount: 'не функция', icon: '', label: '' });
  registerSection(source, reserved);
  source.render = () => '<p>подмена</p>';

  const saved = extensionSection('office');
  assert.equal(saved.render(), '<p>офис</p>');
  assert.equal(saved.mount, null, 'необязательное, но не функция — как не заданное');
  assert.equal(saved.icon, '🧩');
  assert.equal(saved.label, 'office');
  assert.ok(Object.isFrozen(saved));
});

test('адрес раздела работает, пока раздел подключён', () => {
  resetExtensions();
  assert.equal(routeFromHash('#/office:20261206-ab').name, 'dashboard', 'без раздела адрес ведёт в английский');

  registerSection(office(), reserved);
  assert.deepEqual(routeFromHash('#/office:20261206-ab'), { name: 'office', param: '20261206-ab' });
  assert.equal(routeHash({ name: 'office', param: '20261206-ab' }), '#/office:20261206-ab');
  assert.equal(appForRoute('office'), 'office');
  assert.equal(appHome('office'), 'office');
});

test('раздел появляется в меню после встроенных, подпись экранируется', () => {
  resetExtensions();
  registerSection(office({ label: '<b>ИИ</b>-офис' }), reserved);

  assert.deepEqual(menuApps().map((app) => app.id), [...APPS.map((app) => app.id), 'office']);
  const html = renderMainMenu({ activeApp: 'office', activeProgram: 'foundation' });
  assert.ok(html.includes('data-nav="office"'));
  assert.match(html, /data-nav="office"[^>]*aria-current="page"|aria-current="page"[^>]*data-nav="office"/);
  assert.ok(html.includes('&lt;b&gt;ИИ&lt;/b&gt;-офис'));
  assert.ok(!html.includes('<b>ИИ</b>'));
});

test('учителя — вкладка «Учительской» между «Курсом» и «Практикой», а не пункт меню', () => {
  resetExtensions();
  const teachers = { id: 'classroom', icon: '🧑‍🏫', label: 'Учителя', parent: 'english', render: () => '' };
  const parents = { ...reserved, parents: APPS.map((app) => app.id) };
  assert.throws(() => registerSection(teachers, reserved), /вкладкой/, 'хозяина вкладки называет портал');
  assert.throws(() => registerSection({ ...teachers, parent: 'office' }, parents), /вкладкой/, 'только во встроенный раздел');
  registerSection(teachers, parents);
  registerSection(office(), parents);

  assert.deepEqual(menuApps().map((app) => app.id), [...APPS.map((app) => app.id), 'office']);
  assert.deepEqual(routeFromHash('#/classroom'), { name: 'classroom', param: null }, 'старая закладка открывается');
  assert.equal(appForRoute('classroom'), 'english');
  assert.equal(primarySection('classroom'), 'classroom');
  assert.equal(programForRoute('classroom', 'exam'), 'foundation', 'уроки учителей идут по базовому курсу');
  assert.deepEqual(
    navigationForProgram('foundation').map((item) => item.id),
    ['dashboard', 'roadmap', 'classroom', 'vocab'],
  );
  assert.deepEqual(navigationForProgram('exam'), navigationForProgram('foundation'));

  const tabs = renderEnglishNav({ routeName: 'classroom', activeProgram: 'foundation' });
  assert.match(tabs, /class="subnav__tab active" data-nav="classroom" aria-current="page"/);
  const menu = renderMainMenu({ activeApp: appForRoute('classroom'), activeProgram: 'foundation' });
  assert.match(menu, /data-nav="dashboard" aria-label="[^"]+" aria-current="page"/, 'в главном меню подсвечена «Учительская»');
  assert.ok(!menu.includes('data-nav="classroom"'));
});

test('старый адрес раздела ведёт туда, куда раздел его перенёс', () => {
  resetExtensions();
  assert.equal(routeFromHash('#/center').name, 'dashboard', 'без раздела — обзор английского');
  registerSection(office({ aliases: { center: 'tasks' } }), reserved);

  assert.deepEqual(routeFromHash('#/center'), { name: 'office', param: 'tasks' });
  assert.deepEqual(routeFromHash('#/center:old'), { name: 'office', param: 'tasks' });
  assert.equal(appForRoute('center'), 'english', 'сам старый адрес в меню не живёт');
  assert.throws(() => registerSection(office({ id: 'center' }), reserved), /не подключить/, 'имя старого адреса занято');
  for (const aliases of [{ settings: '' }, { office: 'x' }, { 'Bad Name': '' }, { other: 'не/параметр' }]) {
    resetExtensions();
    assert.throws(() => registerSection(office({ aliases }), reserved), /не подключить/, JSON.stringify(aliases));
  }
});

test('раздел прикрепляет свои занятия к урокам курса', () => {
  resetExtensions();
  assert.deepEqual(extensionLessonLinks('a2-u1-l1'), [], 'без раздела у урока нет занятий');
  const lessons = [
    { lesson: 'a2-u1-l1', param: 'emma-3', label: 'Поговорить с Эммой', note: 'Вчера и на прошлой неделе' },
    { lesson: 'a2-u1-l1', param: 'anna-3', label: 'Разобрать правило с Анной' },
    { lesson: 'a2-u1-l2', param: 'emma-3', label: 'Поговорить с Эммой' },
  ];
  registerSection(office({ id: 'classroom', icon: '🧑‍🏫', lessons }), reserved);

  assert.deepEqual(extensionLessonLinks('a2-u1-l1'), [
    { route: 'classroom:emma-3', label: 'Поговорить с Эммой', note: 'Вчера и на прошлой неделе', icon: '🧑‍🏫' },
    { route: 'classroom:anna-3', label: 'Разобрать правило с Анной', note: '', icon: '🧑‍🏫' },
  ]);
  assert.equal(extensionLessonLinks('b2-u1-l1').length, 0);
  assert.ok(Object.isFrozen(extensionSection('classroom').lessons));

  const broken = [
    { lesson: 'урок', param: 'emma-3', label: 'x' },
    { lesson: 'a2-u1-l1', param: 'не/адрес', label: 'x' },
    { lesson: 'a2-u1-l1', param: 'emma-3', label: '  ' },
    { lesson: 'a2-u1-l1', param: 'emma-3', label: 'x'.repeat(61) },
    { lesson: 'a2-u1-l1', param: 'emma-3', label: 'x', note: 42 },
  ];
  for (const link of broken) {
    resetExtensions();
    assert.throws(() => registerSection(office({ lessons: [link] }), reserved), /занятие к уроку/, JSON.stringify(link));
  }
});

test('экран раздела оборачивается контейнером, а сломанный не роняет портал', () => {
  resetExtensions();
  registerSection(office({ render: (param) => `<p>проект ${param}</p>` }), reserved);
  assert.equal(
    renderRoute({ name: 'office', param: '42' }),
    '<div class="ext-section" data-ext-root="office"><p>проект 42</p></div>',
  );

  resetExtensions();
  registerSection(office({ render: () => { throw new Error('сломан'); } }), reserved);
  const { errors, restore } = captureErrors();
  try {
    assert.ok(renderRoute({ name: 'office', param: null }).includes('Раздел не открылся'));
    assert.equal(errors.length, 1);
  } finally {
    restore();
  }
});
