/**
 * Разделы с этого компьютера (extensions.js).
 *
 * Главное здесь — портал на GitHub Pages и на телефоне остаётся прежним:
 * файл разделов там даже не ищут. А раздел с компьютера не может ни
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

const { isLocalHost, registerSection, extensionSections, extensionSection, resetExtensions, loadExtensions } = await import(
  '../src/core/extensions.js'
);
const { isBuiltInRoute, routeFromHash, routeHash } = await import('../src/core/navigation.js');
const { APPS, appForRoute, appHome, menuApps } = await import('../src/core/apps.js');
const { renderMainMenu } = await import('../src/core/shell.js');
const { renderRoute } = await import('../src/core/render-route.js');
const { resetState } = await import('../src/core/storage.js');
const { reloadNotes } = await import('../src/core/notes.js');
const { renderHome } = await import('../src/views/home.js');

const FILE_URL = 'http://localhost:3300/extensions.js';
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
  const ok = await loadExtensions({ hostname: 'user.github.io', url: FILE_URL, api: {}, load: async () => { loaded = true; } });

  assert.equal(ok, false);
  assert.equal(loaded, false);
});

test('раздел подключается: файл получает api портала и регистрирует себя', async () => {
  resetExtensions();
  const api = { registerSection: (section) => registerSection(section, reserved) };
  let seen = null;
  const ok = await loadExtensions({
    hostname: 'localhost',
    url: FILE_URL,
    api,
    load: async (href) => {
      seen = href;
      return { default: (portal) => portal.registerSection(office()) };
    },
  });

  assert.equal(ok, true);
  assert.equal(seen, FILE_URL);
  assert.deepEqual(extensionSections().map((s) => s.id), ['office']);
});

test('нет файла, нет register() или раздел сломан — портал открывается как обычно', async () => {
  resetExtensions();
  const { errors, restore } = captureErrors();
  try {
    const missing = await loadExtensions({ hostname: 'localhost', url: FILE_URL, api: {}, load: async () => { throw new TypeError('404'); } });
    const empty = await loadExtensions({ hostname: 'localhost', url: FILE_URL, api: {}, load: async () => ({}) });
    const broken = await loadExtensions({
      hostname: 'localhost',
      url: FILE_URL,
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
  const ok = await loadExtensions({ hostname: 'localhost', url: FILE_URL, api: {}, load: () => new Promise(() => {}), timeout: 30 });

  assert.equal(ok, false);
  assert.ok(Date.now() - started < 1000);
});

test('встроенные экраны и чужие имена разделу не достаются', () => {
  resetExtensions();
  for (const id of ['home', 'notes', 'settings', 'english', 'dashboard', 'lesson', 'exam']) {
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
  const source = office({ mount: 'не функция', homeCard: () => '<p>карточка</p>', icon: '', label: '' });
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
  assert.equal(routeFromHash('#/office:20261206-ab').name, 'home', 'без раздела адрес ведёт на «Сегодня»');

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

test('карточка раздела на «Сегодня»: своя обёртка, сломанная не мешает остальным', () => {
  store.clear();
  resetState();
  reloadNotes();

  resetExtensions();
  registerSection(office({ homeCard: () => '<article>офис</article>' }), reserved);
  registerSection(office({ id: 'tasks', label: 'Задачи' }), reserved);
  let html = renderHome();
  assert.ok(html.includes('<div class="home-ext" data-ext-card="office"><article>офис</article></div>'));
  assert.ok(!html.includes('data-ext-card="tasks"'), 'раздел без карточки на «Сегодня» не появляется');

  resetExtensions();
  registerSection(office({ homeCard: () => { throw new Error('сломана'); } }), reserved);
  const { errors, restore } = captureErrors();
  try {
    html = renderHome();
    assert.ok(!html.includes('data-ext-card'));
    assert.ok(html.includes('Английский') || html.includes('data-nav="dashboard"'), 'остальной экран на месте');
    assert.equal(errors.length, 1);
  } finally {
    restore();
  }
  resetExtensions();
});
