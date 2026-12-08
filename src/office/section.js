// «ИИ-офис» — раздел «Личного портала»: задачи, материалы, команда агентов и инструменты.
//
// Портал перерисовывает страницу целиком при каждом переходе, а лента агентов живая:
// в неё идёт поток событий с сервера. Поэтому весь раздел — один постоянный элемент.
// Портал при отрисовке только отводит ему место (mount), и поток, лента и набранный
// текст переживают перерисовку.
//
// Вкладка — в адресе: #/office:tasks, :materials, :team, :tools. Поручение команды
// открывается по своему номеру (#/office:<id>) во вкладке «Команда». «Задачи»,
// «Материалы» и «Инструменты» — бывший «Рабочий центр» (work.js): они есть, только
// когда на компьютере лежит его содержимое.
//
// Задача — главное: поручение команде даётся из карточки задачи и помнит её (taskId),
// а поручение, данное прямо во вкладке «Команда», сервер делает новой задачей.
import { md } from './md.js';
import { centerAvailable, createWork } from './work.js';

let portal = null; // что даёт портал: navigate, routeHash, englishSummary, esc
let root = null; // постоянный элемент раздела
let TEAM = {};
let CAPS = {};
let projects = []; // поручения команды: колонка слева и поиск
let reachable = true; // отвечает ли сервер: он может остановиться, пока портал открыт
let current = null; // { id, es, msgs: Map, project, result }
let routeParam = null; // вкладка или поручение из адреса: после «Проверить снова» открывается то же
let work = null; // задачи, материалы и инструменты; null — содержимого центра на компьютере нет
let query = ''; // поиск по офису
let forTask = null; // { id, title, materials } — задача, для которой пишется поручение
const attachPick = new Set(); // материалы задачи, отмеченные для этого поручения

const TABS = [
  { id: 'tasks', icon: '✅', label: 'Задачи', center: true },
  { id: 'materials', icon: '📚', label: 'Материалы', center: true },
  { id: 'team', icon: '🤖', label: 'Команда' },
  { id: 'tools', icon: '🧰', label: 'Инструменты', center: true },
];
const tabs = () => TABS.filter((t) => !t.center || work);

/** Вкладка по адресу. Чужое имя — номер поручения, оно во вкладке «Команда». */
function tabFor(param) {
  if (tabs().some((t) => t.id === param)) return param;
  if (param && !TABS.some((t) => t.id === param)) return 'team';
  return work ? 'tasks' : 'team';
}

const $ = (name) => root.querySelector(`[data-o="${name}"]`);
const SHARE_ENGLISH_KEY = 'aiOffice.shareEnglish';
/** Сводка прогресса английского из портала; сломалась — задача уходит без неё. */
const englishSummary = () => {
  try { return String(portal.englishSummary?.() || ''); } catch { return ''; }
};
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
};
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const KIND_LABEL = { plan: 'План', work: 'Работа', review: 'Проверка', replan: 'Разбор замечаний', fix: 'Доработка', final: 'Итог' };
const STATUS = { running: 'В работе', done: 'Готово', error: 'Ошибка' };
const SKILL_BADGE = { web: '🔎 интернет', code: '🧮 Python' };
const MODE_LABEL = { quick: '⚡ Быстрый режим', standard: '⚖️ Обычный режим', deep: '🔬 Глубокий режим' };
const MODE_ICON = { quick: '⚡ ', deep: '🔬 ' };
const SAMPLE_TASK = 'Разработать физического идеального робота с ИИ: для чего он, как устроен (механика, сенсоры, вычисления, ИИ), как с ним взаимодействует человек, сколько стоит и как довести его до прототипа.';

// Расход токенов: {in, out, cached, usd} у каждого сообщения
const dec = (x, d) => x.toFixed(d).replace('.', ',');
const fmtNum = (n) => (n < 1000 ? String(n) : n < 1e6 ? `${dec(n / 1000, n < 1e4 ? 1 : 0)} тыс.` : `${dec(n / 1e6, n < 1e7 ? 2 : 1)} млн`);
const fmtUsd = (x) => '$' + dec(x, x < 1 ? 3 : 2);
function addUsage(a, b) {
  if (!b) return a;
  const s = a || { in: 0, out: 0, cached: 0, usd: 0 };
  return { in: s.in + (b.in || 0), out: s.out + (b.out || 0), cached: s.cached + (b.cached || 0), usd: s.usd + (b.usd || 0) };
}
const usageText = (u) => `🪙 ${u.usd ? `≈${fmtUsd(u.usd)} · ` : ''}${fmtNum(u.in + u.out)} ток.`;
const usageTitle = (u) => `Токены: вход ${fmtNum(u.in)} (из них из кэша ${fmtNum(u.cached)} — они обходятся намного дешевле), выход ${fmtNum(u.out)}.` +
  (u.usd ? '\nСумма — оценка Claude Code по ценам API. По подписке деньги не списываются: сумма помогает сравнить, какие шаги тратят больше лимита.' : '');

// Действия агентов в ленте
const ACT = {
  search: { icon: '🔎', html: (a) => `Поиск: «${esc(a.label)}»` },
  fetch: { icon: '📄', html: (a) => `Читает: ${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.label)}</a>` : esc(a.label)}` },
  run: { icon: '🧮', html: (a) => `Расчёт: <code>${esc(a.label)}</code>` },
  write: { icon: '💾', html: (a) => `Сохраняет файл <b>${esc(a.label)}</b>` },
  edit: { icon: '✏️', html: (a) => `Правит файл <b>${esc(a.label)}</b>` },
  read: { icon: '👁', html: (a) => `Читает файл <b>${esc(a.label)}</b>` },
  list: { icon: '📁', html: () => 'Смотрит файлы проекта' },
  note: { icon: '💭', html: (a) => `<i>${esc(a.label)}</i>` },
  other: { icon: '⚙️', html: (a) => esc(a.label) },
};
const COUNT = {
  search: ['поиск', 'поиска', 'поисков'],
  fetch: ['страница', 'страницы', 'страниц'],
  run: ['расчёт', 'расчёта', 'расчётов'],
  write: ['файл', 'файла', 'файлов'],
};
const plural = (n, [one, few, many]) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
function actSummary(list) {
  const c = {};
  for (const a of list) c[a.kind] = (c[a.kind] || 0) + 1;
  const parts = Object.keys(COUNT).filter((k) => c[k]).map((k) => `${ACT[k].icon} ${c[k]} ${plural(c[k], COUNT[k])}`);
  const errs = list.filter((a) => a.error).length;
  return (parts.join(' · ') || 'Действия') + (errs ? ` · ⚠️ ${errs} не удалось` : '');
}
const when = (ts) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const MARKUP = `
  <nav class="subnav office-nav" data-o="nav" aria-label="ИИ-офис" hidden>
    <div class="subnav__tabs" data-o="tabs"></div>
    <label class="office-search">
      <span aria-hidden="true">🔎</span>
      <input type="search" data-o="search" placeholder="Найти задачу, материал или поручение" aria-label="Поиск по офису" autocomplete="off">
      <kbd>Ctrl K</kbd>
    </label>
  </nav>

  <section class="card card--still office-down" data-o="down" hidden>
    <h2>Сервер портала не отвечает</h2>
    <p>Сервер остановился, а офису он нужен: агентам, задачам и материалам.
      Запустите «Открыть портал.cmd» или команду <code>npm start</code> в папке портала.</p>
    <button class="btn" data-o="retry">Проверить снова</button>
  </section>

  <div data-o="main">
  <div data-o="work" hidden></div>

  <div data-o="teamPane">
  <header class="office-head">
    <div>
      <h1>Команда</h1>
      <p class="subtitle office-engine" data-o="engine"></p>
    </div>
    <button class="btn btn-primary" data-o="new">+ Новое поручение</button>
  </header>

  <div class="office" data-o="body">
    <aside class="office-side">
      <h3 class="office-subhead">Поручения</h3>
      <ul class="office-history" data-o="history"></ul>
      <details class="office-team" open>
        <summary class="office-subhead">Команда</summary>
        <ul data-o="team"></ul>
      </details>
    </aside>

    <div class="office-pane">
      <section class="card card--still office-setup" data-o="setup" hidden>
        <h2>Подключите Claude</h2>
        <p><b>Рекомендуется — Claude Code.</b> Тогда агенты смогут искать в интернете, считать на Python и сохранять файлы.
          Выполните в терминале <code>claude auth login</code>, войдите в аккаунт и нажмите
          <button class="office-link" data-o="recheck">проверить снова</button>.</p>
        <p class="faint">Или вставьте ключ Claude API (начинается с <code>sk-ant-</code>): тогда агенты будут только писать текст, без инструментов.
          Ключ сохранится только на этом компьютере, в файле <code>server/.env</code> папки портала.</p>
        <form class="office-row" data-o="keyForm">
          <input class="text-input" data-o="keyInput" type="password" placeholder="sk-ant-..." autocomplete="off" aria-label="Ключ Claude API">
          <button class="btn">Сохранить</button>
        </form>
        <p class="office-err" data-o="keyErr"></p>
      </section>

      <section class="card card--still office-compose" data-o="compose">
        <h2>Какое поручение дать команде?</h2>
        <div class="office-taskref" data-o="taskRef" hidden>
          <span>✅ Для задачи</span> <strong data-o="taskRefTitle"></strong>
          <button type="button" class="office-link" data-o="taskUnlink">не связывать</button>
        </div>
        <fieldset class="office-attach" data-o="attach" hidden>
          <legend>📎 Приложить материалы задачи</legend>
          <div data-o="attachList"></div>
          <p class="faint">Текст отмеченных материалов уйдёт в Claude вместе с поручением. Без отметки «можно отправлять в Claude» материал остаётся на компьютере.</p>
        </fieldset>
        <p class="faint office-tasknote" data-o="taskNote" hidden>Поручение появится и во вкладке «Задачи» — новой задачей. Чтобы поручить работу по готовой задаче, откройте её карточку.</p>
        <form data-o="taskForm">
          <textarea class="text-input" data-o="taskInput" rows="4" aria-label="Поручение для команды"
            placeholder="Например: сравнить три CRM для малого бизнеса и посчитать стоимость на год — или составить план занятий английским на неделю"></textarea>
          <div class="office-modes" role="radiogroup" aria-label="Режим работы">
            <label class="office-mode"><input type="radio" name="office-mode" value="quick">
              <span><b>⚡ Быстрый</b><small>Один специалист, без проверки. Письма, переводы, короткие тексты, простые вопросы. Дешевле всего.</small></span></label>
            <label class="office-mode"><input type="radio" name="office-mode" value="standard" checked>
              <span><b>⚖️ Обычный</b><small>2–3 специалиста, проверка критиком, итог директора. Исследования и расчёты.</small></span></label>
            <label class="office-mode"><input type="radio" name="office-mode" value="deep">
              <span><b>🔬 Глубокий</b><small>До 4 специалистов; после проверки они исправляют ошибки и пересчитывают файлы. Дороже и дольше.</small></span></label>
          </div>
          <label class="office-opt" data-o="codeOpt" hidden>
            <input type="checkbox" data-o="allowCode" checked>
            <span>Специалисты могут запускать расчёты на Python на этом компьютере
              <small class="faint">— команды ограничены папкой проекта; у того, кто считает, нет доступа в интернет</small></span>
          </label>
          <label class="office-opt" data-o="englishOpt" hidden>
            <input type="checkbox" data-o="shareEnglish">
            <span>Показать команде мой прогресс в английском
              <small class="faint">— короткая сводка (уровень, трудные слова, слабые места) уйдёт в Claude вместе с задачей; её получит преподаватель английского</small></span>
          </label>
          <details class="office-english" data-o="englishDetails" hidden>
            <summary>Что именно получит преподаватель</summary>
            <pre data-o="englishText"></pre>
          </details>
          <div class="office-submit">
            <span class="faint">Ctrl+Enter — отправить</span>
            <button class="btn btn-primary" data-o="runBtn">Запустить команду</button>
          </div>
        </form>
        <p class="office-err" data-o="taskErr"></p>
      </section>

      <section class="office-project" data-o="project" hidden>
        <header class="office-phead">
          <div>
            <div class="office-pmeta"><span data-o="pmeta"></span><span data-o="pmode"></span><span class="office-usage" data-o="pusage" hidden></span></div>
            <h2 data-o="ptask"></h2>
            <button type="button" class="office-taskchip" data-o="ptaskLink" hidden></button>
            <p class="faint office-attached" data-o="pmaterials" hidden></p>
          </div>
          <div class="office-pactions">
            <span class="office-badge" data-o="pstatus"></span>
            <button class="btn" data-o="stopBtn" hidden>Остановить</button>
          </div>
        </header>
        <ol class="office-pipeline" data-o="pipeline"></ol>
        <div class="office-feed" data-o="feed"></div>
        <div class="card card--still office-files" data-o="files" hidden>
          <div class="office-fhead"><h3>📎 Файлы проекта</h3><span class="faint" data-o="fdir"></span></div>
          <ul data-o="flist"></ul>
        </div>
        <div class="card card--still office-result" data-o="result" hidden>
          <div class="office-rhead">
            <div class="office-rtitle"><h2>Итоговый результат</h2><p class="faint office-intask" data-o="resultTask" hidden>📌 Итог записан в карточку задачи — там же можно принять следующий шаг, который предложил директор.</p></div>
            <div>
              <button class="btn btn-ghost" data-o="copyBtn">Копировать</button>
              <button class="btn btn-ghost" data-o="dlFullBtn" title="Итог и полные отчёты сотрудников и критика">Скачать с приложениями</button>
              <button class="btn btn-primary" data-o="dlBtn">Скачать итог .md</button>
            </div>
          </div>
          <article class="office-md" data-o="resultBody"></article>
        </div>
      </section>
    </div>
  </div>
  </div>
  </div>`;

// ---------- Раздел для портала ----------

/**
 * Раздел офиса или null, если сервер офиса не отвечает: значит, портал открыт не с него
 * (при разработке или из сохранённой копии), и показывать в меню нечего.
 */
export async function createOfficeSection(portalApi) {
  portal = portalApi;
  build();
  if (!(await connect())) return null;
  // Задачи, материалы и инструменты — только там, где лежит содержимое центра
  if (await centerAvailable()) {
    work = createWork(portal, { list: () => projects, assign: composeFor });
    $('work').append(work.el);
    void work.load();
  }
  renderTabs(null);
  await loadProjects();
  work?.redraw();
  return {
    id: 'office',
    icon: '🤖',
    label: 'ИИ-офис',
    // Старая закладка «Рабочего центра» открывает задачи
    aliases: work ? { center: 'tasks' } : {},
    // Разметку держим сами: экран — постоянный элемент, который mount ставит на место
    render: () => '',
    mount(container, param) {
      container.append(root);
      // Переход в другую вкладку или к поручению закрывает поиск; перерисовка портала — нет
      if (param !== routeParam) clearSearch();
      routeParam = param;
      if (reachable) showRoute(param);
      // Пока ждём сервер, могли уйти в другой раздел: тогда показывать нечего
      else connect().then((ok) => ok && root.isConnected && showRoute(routeParam));
    },
    unmount() {
      current?.es?.close();
      current = null;
      work?.close();
    },
  };
}

function showRoute(param) {
  $('nav').hidden = !work;
  if (query) {
    showSearch();
    return;
  }
  const tab = tabFor(param);
  renderTabs(tab);
  $('work').hidden = tab === 'team';
  $('teamPane').hidden = tab !== 'team';
  if (tab !== 'team') {
    // Лента агентов живая только на своей вкладке
    current?.es?.close();
    current = null;
    work.show(tab);
    return;
  }
  if (param && param !== 'team') {
    if (current?.id !== param) openProject(param);
    else renderHistory();
  } else {
    showCompose();
  }
  loadHistory();
}

function renderTabs(active) {
  $('tabs').innerHTML = tabs().map((t) => {
    const on = t.id === active;
    return `<button class="subnav__tab${on ? ' active' : ''}" data-tab="${t.id}"${on ? ' aria-current="page"' : ''}>
      <span aria-hidden="true">${t.icon}</span><span>${t.label}</span>
    </button>`;
  }).join('');
}

/** Поиск по задачам, материалам и поручениям: вместо вкладки — результаты. */
function showSearch() {
  renderTabs(null);
  current?.es?.close();
  current = null;
  $('teamPane').hidden = true;
  $('work').hidden = false;
  work.search(query, projects);
}

// ---------- Поручение по задаче ----------

/** Текст поручения из карточки задачи: название и то, что о ней уже известно. */
function briefFrom(task) {
  const part = (label, value) => (String(value || '').trim() ? `${label}: ${String(value).trim()}` : '');
  return [
    String(task.title || '').trim(),
    part('Открытый вопрос', task.question),
    part('Что уже проверено', task.simulation),
    part('Принятое решение', task.decision),
    part('Следующий шаг', task.next_step),
  ].filter(Boolean).join('\n\n');
}

/** Карточка задачи → вкладка «Команда» с поручением по этой задаче. */
function composeFor(task) {
  forTask = { id: task.id, title: task.title, materials: task.materials || [] };
  attachPick.clear();
  $('taskInput').value = briefFrom(task);
  $('taskErr').textContent = '';
  if (routeParam === 'team') showRoute('team');
  else portal.navigate('office:team');
}

function renderTaskRef() {
  $('taskRef').hidden = !forTask;
  $('taskRefTitle').textContent = forTask ? `«${forTask.title}»` : '';
  $('taskNote').hidden = !!forTask || !work;
  renderAttach();
}

/**
 * Материалы задачи для поручения. Приложить можно только материал с отметкой
 * «можно отправлять в Claude»; у остальных — кнопка, которая ставит отметку после подтверждения.
 * Сервер проверяет то же самое ещё раз.
 */
function renderAttach() {
  const list = forTask && work ? work.materialsFor(forTask) : [];
  $('attach').hidden = !list.length;
  $('attachList').replaceChildren(...list.map((m) => {
    const row = document.createElement('div');
    row.className = `office-attach__row${m.allowed ? '' : ' is-locked'}`;
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.disabled = !m.allowed;
    box.checked = m.allowed && attachPick.has(m.id);
    box.addEventListener('change', () => {
      if (box.checked) attachPick.add(m.id);
      else attachPick.delete(m.id);
    });
    const title = document.createElement('span');
    title.textContent = m.allowed ? m.title : `🔒 ${m.title} — только на компьютере`;
    label.append(box, title);
    row.append(label);
    if (!m.allowed) {
      const allow = document.createElement('button');
      allow.type = 'button';
      allow.className = 'office-link';
      allow.textContent = 'разрешить отправку…';
      allow.addEventListener('click', async () => {
        allow.disabled = true;
        try {
          if (await work.allowCloud(m.id)) attachPick.add(m.id);
        } catch (err) { $('taskErr').textContent = err.message; }
        renderAttach();
      });
      row.append(allow);
    }
    return row;
  }));
}

/** Какие материалы задачи ушли с поручением: их текст видела команда. */
function showMaterials(list) {
  const line = $('pmaterials');
  line.hidden = !Array.isArray(list) || !list.length;
  line.textContent = line.hidden ? '' : `📎 С материалами: ${list.map((m) => m.title).join(', ')}`;
}

/** Поручение знает свою задачу: по кнопке — её карточка во вкладке «Задачи». */
function showTaskLink(taskId) {
  const link = $('ptaskLink');
  link.hidden = !taskId || !work;
  if (link.hidden) return;
  const title = work.taskTitle(taskId);
  link.textContent = title ? `✅ Задача: ${title} →` : '✅ Открыть задачу →';
}

function clearSearch() {
  query = '';
  $('search').value = '';
}

// ---------- Подключение ----------

/** Спрашивает у сервера состояние Claude. Сервер не отвечает — раздел объясняет, как его запустить. */
async function connect() {
  try {
    const st = await api('/api/status');
    TEAM = {};
    st.team.forEach((t) => (TEAM[t.id] = t));
    reachable = true;
    setEngine(st.engine, st.caps);
  } catch {
    reachable = false;
  }
  $('down').hidden = reachable;
  $('main').hidden = !reachable;
  $('nav').hidden = !reachable || !work;
  $('engine').hidden = !reachable; // без сервера строка о движке была бы старой
  return reachable;
}

function build() {
  root = document.createElement('div');
  root.className = 'office-root';
  root.innerHTML = MARKUP;

  const mode = localStorage.getItem('aiOffice.mode');
  if (Object.hasOwn(MODE_LABEL, mode)) root.querySelector(`input[name="office-mode"][value="${mode}"]`).checked = true;

  // Прогресс английского уходит команде только по галочке; выбор запоминается на этом компьютере
  if (typeof portal.englishSummary === 'function') {
    $('englishOpt').hidden = false;
    $('englishDetails').hidden = false;
    $('shareEnglish').checked = localStorage.getItem(SHARE_ENGLISH_KEY) === '1';
    $('shareEnglish').addEventListener('change', () => localStorage.setItem(SHARE_ENGLISH_KEY, $('shareEnglish').checked ? '1' : '0'));
    $('englishDetails').addEventListener('toggle', () => {
      if ($('englishDetails').open) $('englishText').textContent = englishSummary() || 'Сводка пока пустая.';
    });
  }

  $('new').addEventListener('click', () => {
    // Новое поручение — без задачи: сервер сделает его новой задачей
    forTask = null;
    attachPick.clear();
    if (routeParam === 'team') showRoute('team');
    else portal.navigate('office:team');
  });
  $('taskUnlink').addEventListener('click', () => {
    forTask = null;
    attachPick.clear();
    renderTaskRef();
  });
  $('ptaskLink').addEventListener('click', () => {
    const taskId = current?.project?.taskId;
    if (!taskId || !work) return;
    portal.navigate('office:tasks');
    void work.openTask(taskId);
  });
  $('retry').addEventListener('click', async () => {
    if (await connect()) showRoute(routeParam);
  });

  // Вкладки офиса: адрес меняет портал, а экран рисует showRoute
  $('tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    clearSearch();
    portal.navigate(`office:${tab.dataset.tab}`);
  });
  $('search').addEventListener('input', () => {
    query = $('search').value.trim().toLocaleLowerCase('ru');
    showRoute(routeParam);
  });
  $('search').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !$('search').value) return;
    clearSearch();
    showRoute(routeParam);
  });
  // Ctrl+K — поиск, в любой раскладке
  document.addEventListener('keydown', (e) => {
    if (!work || !root.isConnected || $('nav').hidden || !(e.ctrlKey || e.metaKey) || e.code !== 'KeyK') return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    $('search').focus();
    $('search').select();
  });
  $('keyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('keyErr').textContent = '';
    try {
      const r = await api('/api/key', { method: 'POST', body: JSON.stringify({ key: $('keyInput').value }) });
      $('keyInput').value = '';
      setEngine(r.engine, r.caps);
    } catch (err) { $('keyErr').textContent = err.message; }
  });
  $('recheck').addEventListener('click', async () => {
    $('keyErr').textContent = 'Проверяю…';
    try {
      const r = await api('/api/recheck', { method: 'POST' });
      $('keyErr').textContent = r.engine ? '' : 'Claude Code пока не подключён.';
      setEngine(r.engine, r.caps);
    } catch (err) { $('keyErr').textContent = err.message; }
  });

  $('taskInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('taskForm').requestSubmit();
  });
  $('taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('taskErr').textContent = '';
    $('runBtn').disabled = true;
    try {
      const mode = root.querySelector('input[name="office-mode"]:checked')?.value || 'standard';
      localStorage.setItem('aiOffice.mode', mode);
      const p = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          task: $('taskInput').value, allowCode: $('allowCode').checked, mode,
          ...($('shareEnglish').checked ? { english: englishSummary() } : {}),
          ...(forTask ? { taskId: forTask.id } : {}),
          ...(forTask && attachPick.size ? { materials: [...attachPick] } : {}),
        }),
      });
      $('taskInput').value = '';
      forTask = null;
      attachPick.clear();
      renderTaskRef();
      // Поручение без карточки стало новой задачей — список задач сверяется с сервером
      void work?.refreshTasks();
      portal.navigate(`office:${p.id}`);
    } catch (err) {
      $('taskErr').textContent = err.message;
      // Отметку могли снять в другой вкладке: показываем материалы такими, какие они сейчас
      if (attachPick.size && work) {
        await work.load();
        for (const m of work.materialsFor(forTask || {})) if (!m.allowed) attachPick.delete(m.id);
        renderAttach();
      }
    }
    $('runBtn').disabled = false;
  });

  $('stopBtn').addEventListener('click', () => {
    api(`/api/projects/${current.id}/stop`, { method: 'POST' }).catch((err) => setStatus('error', err.message));
  });
  $('copyBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(current.result || '');
    $('copyBtn').textContent = 'Скопировано';
    setTimeout(() => ($('copyBtn').textContent = 'Копировать'), 1500);
  });
  $('dlBtn').addEventListener('click', () => download(current.result || '', ''));
  $('dlFullBtn').addEventListener('click', () => download(fullDocument(), ' (с приложениями)'));
}

function renderTeam() {
  $('team').innerHTML = Object.values(TEAM).map((t) => `
    <li><span class="office-av" style="--c:${esc(t.color)}">${esc(t.emoji)}</span>
      <div><b>${esc(t.name)}</b><small>${esc(t.title)}</small>
        ${t.tools?.length ? `<span class="office-skills">${t.tools.map((x) =>
          `<em class="${CAPS[x] ? '' : 'off'}" title="${CAPS[x] ? '' : 'Доступно при подключении через Claude Code'}">${SKILL_BADGE[x] || esc(x)}</em>`).join('')}</span>` : ''}
      </div></li>`).join('') +
    `<li class="office-hire"><span class="office-av" style="--c:#8d857a">＋</span>
      <div><b>Новые специалисты</b><small>Директор нанимает их под задачу: переводчика, юриста, маркетолога…</small></div></li>`;
}

function setEngine(engine, caps = {}) {
  CAPS = caps;
  $('setup').hidden = !!engine;
  $('engine').textContent = {
    cli: '● Claude Code: агенты с инструментами',
    api: '● Claude API: только текст',
    mock: '● Тестовый режим: ответы ненастоящие',
  }[engine] || '○ Claude не подключён';
  $('engine').className = 'subtitle office-engine ' + (engine ? 'on' : 'off');
  $('codeOpt').hidden = !caps.code;
  renderTeam();
}

// ---------- Проекты ----------

async function loadProjects() {
  try {
    projects = await api('/api/projects');
    reachable = true;
  } catch (err) {
    // Сеть недоступна — сервер выключен. Прочие ошибки список не трогают
    if (err instanceof TypeError) reachable = false;
  }
  return projects;
}

async function loadHistory() {
  await loadProjects();
  if (!projects.length && !$('taskInput').value) $('taskInput').value = SAMPLE_TASK;
  renderHistory();
}

function renderHistory() {
  $('history').innerHTML = projects.map((p) => `
    <li><a class="office-history__item${current?.id === p.id ? ' active' : ''}" href="${esc(portal.routeHash(`office:${p.id}`))}">
      <span class="office-history__task"><span class="office-dot office-dot--${esc(p.status)}"></span>${MODE_ICON[p.mode] || ''}${esc(p.task.slice(0, 90))}</span>
      <small>${esc(when(p.createdAt))}</small></a></li>`).join('') ||
    '<li class="office-empty">Пока пусто</li>';
}

function showCompose() {
  current?.es?.close();
  current = null;
  $('project').hidden = true;
  $('compose').hidden = false;
  renderTaskRef();
  renderHistory();
  $('taskInput').focus({ preventScroll: true });
}

function openProject(id) {
  current?.es?.close();
  $('compose').hidden = true;
  $('project').hidden = false;
  $('feed').innerHTML = '';
  $('result').hidden = true;
  $('files').hidden = true;
  $('pipeline').innerHTML = '';
  $('pmode').textContent = '';
  $('pusage').hidden = true;
  $('ptask').textContent = '';
  $('ptaskLink').hidden = true;
  showMaterials(null);
  root.querySelector('.office-perror')?.remove();
  current = { id, msgs: new Map(), project: null, result: '' };
  const es = new EventSource(`/api/projects/${encodeURIComponent(id)}/events`);
  current.es = es;
  es.onmessage = (e) => handle(JSON.parse(e.data));
  es.onerror = () => es.close();
  renderHistory();
}

function handle(ev) {
  const c = current;
  if (!c) return;
  const m = ev.id ? c.msgs.get(ev.id) : null;
  switch (ev.type) {
    case 'snapshot': {
      const p = ev.project;
      if (!p) { $('ptask').textContent = 'Проект не найден'; return; }
      c.project = p;
      $('ptask').textContent = p.task;
      showTaskLink(p.taskId);
      showMaterials(p.materials);
      $('pmeta').textContent = new Date(p.createdAt).toLocaleString('ru-RU');
      $('pmode').textContent = (MODE_LABEL[p.mode] || MODE_LABEL.standard) + (p.english ? ' · 🎓 с прогрессом английского' : '');
      p.messages.forEach((msg) => addMsg(msg));
      renderFiles(p.files, p.dir);
      setStatus(p.status, p.error);
      if (p.result) showResult(p.result);
      break;
    }
    case 'start': addMsg(ev.msg); break;
    case 'delta':
      if (!m) return;
      m.data.text += ev.text;
      scheduleRender(m);
      break;
    case 'reset':
      if (!m) return;
      m.data.text = '';
      scheduleRender(m);
      break;
    case 'activity':
      if (!m) return;
      m.data.activity.push(ev.item);
      renderActs(m);
      break;
    case 'activityError': {
      const item = m?.data.activity.find((a) => a.id === ev.toolId);
      if (item) { item.error = true; renderActs(m); }
      break;
    }
    case 'end': {
      const mm = c.msgs.get(ev.msg.id);
      if (!mm) return;
      Object.assign(mm.data, ev.msg);
      renderMsg(mm);
      if (ev.msg.kind === 'final') showResult(ev.msg.text);
      break;
    }
    case 'files': renderFiles(ev.files); break;
    case 'result': showResult(ev.text); break;
    case 'status':
      if (c.project) c.project.status = ev.status;
      setStatus(ev.status, c.project?.error);
      loadHistory();
      break;
    case 'error':
      if (c.project) c.project.error = ev.error;
      setStatus('error', ev.error);
      break;
  }
  updatePipeline();
}

function addMsg(data) {
  // Внешний вид — из самого сообщения (так видны и нанятые специалисты), для старых проектов — из штата
  const t = TEAM[data.agent] || {};
  const el = document.createElement('div');
  el.className = `office-msg office-msg--${esc(data.kind)}`;
  el.style.setProperty('--c', data.color || t.color || '#666');
  el.innerHTML = `
    <div class="office-mhead">
      <span class="office-av">${esc(data.emoji || t.emoji || '🤖')}</span>
      <b>${esc(data.name)}</b>${data.hired ? '<span class="office-hired" title="Директор пригласил этого специалиста под задачу">новый</span>' : ''}
      <span class="office-tag">${KIND_LABEL[data.kind] || ''}</span>
      <span class="faint office-model">${esc(data.model || t.model || '')}</span>
      <span class="office-usage faint"></span>
      <span class="office-time faint"></span>
    </div>
    ${data.assignment ? `<div class="office-assign"><b>Задание:</b> ${esc(data.assignment)}</div>` : ''}
    <details class="office-acts" hidden><summary></summary><ul></ul></details>
    <div class="office-mbody office-md"></div>
    ${data.kind === 'final' ? '' : '<button class="office-link office-toggle" hidden>Развернуть</button>'}`;
  $('feed').appendChild(el);
  const m = { data: { activity: [], ...data, activity: [...(data.activity || [])] }, el, raf: 0 };
  current.msgs.set(data.id, m);
  const tg = el.querySelector('.office-toggle');
  tg?.addEventListener('click', () => {
    el.classList.toggle('collapsed');
    tg.textContent = el.classList.contains('collapsed') ? 'Развернуть' : 'Свернуть';
  });
  el.querySelector('.office-acts').open = !data.done;
  renderMsg(m);
  if (!data.done && root.isConnected) el.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

function scheduleRender(m) {
  if (m.raf) return;
  m.raf = requestAnimationFrame(() => { m.raf = 0; renderMsg(m); });
}

function renderActs(m) {
  const { data, el } = m;
  const box = el.querySelector('.office-acts');
  const list = data.activity || [];
  box.hidden = !list.length;
  if (!list.length) return;
  box.querySelector('summary').textContent = (data.done ? '' : 'Работает: ') + actSummary(list);
  box.querySelector('ul').innerHTML = list.map((a) => {
    const k = ACT[a.kind] || ACT.other;
    return `<li class="office-act office-act--${esc(a.kind)}${a.error ? ' failed' : ''}"><span>${k.icon}</span><span>${k.html(a)}${a.error ? ' <em class="office-err">— не удалось</em>' : ''}</span></li>`;
  }).join('');
}

function renderMsg(m) {
  const { data, el } = m;
  const body = el.querySelector('.office-mbody');
  const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 120;
  if (!data.done && !data.text) body.innerHTML = `<span class="office-thinking">${data.activity?.length ? 'работает' : 'думает'}<i>.</i><i>.</i><i>.</i></span>`;
  else body.innerHTML = md(data.text) + (data.done ? '' : '<span class="office-caret"></span>');
  el.classList.toggle('working', !data.done);
  if (data.done && data.endedAt && data.startedAt) {
    el.querySelector('.office-time').textContent = fmtDuration(data.endedAt - data.startedAt);
  }
  if (data.usage) {
    const u = el.querySelector('.office-usage');
    u.textContent = usageText(data.usage);
    u.title = usageTitle(data.usage);
  }
  if (data.done && !m.closedOnce) {
    m.closedOnce = true;
    el.querySelector('.office-acts').open = false;
    const tg = el.querySelector('.office-toggle');
    if (tg && data.kind !== 'plan') {
      // Готовую работу сворачиваем, чтобы лента читалась
      el.classList.add('collapsed');
      tg.hidden = false;
    }
  }
  renderActs(m);
  if (!data.done && nearBottom && root.isConnected) scrollTo({ top: document.body.scrollHeight });
}

const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
};

function updatePipeline() {
  if (!current) return;
  const msgs = [...current.msgs.values()].map((m) => m.data);
  const mode = current.project?.mode || 'standard';
  const st = (m) => (m ? (m.done ? 'done' : 'active') : '');
  const find = (kind) => msgs.find((m) => m.kind === kind);
  const plan = find('plan');
  const workers = msgs.filter((m) => m.kind === 'work');
  // Состав команды — из плана директора (у старых проектов — из его текста)
  const planned = plan?.steps || (plan?.text.match(/\*\*([^*]+)\*\* —/g) || []).map((s) => s.slice(2, -4));
  const names = planned.length ? planned : workers.map((w) => w.name);
  const steps = [{ label: 'Директор: план', state: st(plan) }];
  names.forEach((n, i) => steps.push({ label: n, state: st(workers[i]) }));
  if (!names.length) steps.push({ label: mode === 'quick' ? 'Исполнитель' : 'Команда', state: '' });
  if (mode !== 'quick') steps.push({ label: 'Критик', state: st(find('review')) });
  if (mode === 'deep') {
    const rp = find('replan');
    steps.push({ label: 'Доработка', state: !rp ? '' : rp.done && find('final') ? 'done' : 'active' });
  }
  steps.push({ label: 'Итог', state: mode === 'quick' ? (current.result ? 'done' : '') : st(find('final')) });
  $('pipeline').innerHTML = steps.map((s) => `<li class="${s.state}">${esc(s.label)}</li>`).join('');

  const sum = msgs.reduce((s, m) => addUsage(s, m.usage), null);
  $('pusage').hidden = !sum;
  if (sum) {
    $('pusage').textContent = usageText(sum);
    $('pusage').title = 'Расход всего проекта. ' + usageTitle(sum);
  }
}

function renderFiles(files = [], dir) {
  if (dir) $('fdir').textContent = 'Папка: ' + dir;
  $('files').hidden = !files.length;
  const path = (name) => name.split('/').map(encodeURIComponent).join('/');
  const size = (n) => (n < 1024 ? `${n} Б` : `${(n / 1024).toFixed(1).replace('.', ',')} КБ`);
  $('flist').innerHTML = files.map((f) =>
    `<li><a href="/api/projects/${encodeURIComponent(current.id)}/files/${path(f.name)}">${esc(f.name)}</a> <span class="faint">${size(f.size)}</span></li>`).join('');
}

function setStatus(status, error) {
  $('pstatus').textContent = STATUS[status] || status;
  $('pstatus').className = `office-badge ${esc(status)}`;
  $('stopBtn').hidden = status !== 'running';
  let e = root.querySelector('.office-perror');
  if (status === 'error' && error) {
    if (!e) { e = document.createElement('p'); e.className = 'office-perror office-err'; $('feed').after(e); }
    e.textContent = 'Ошибка: ' + error;
  } else e?.remove();
}

function showResult(text) {
  $('result').hidden = false;
  $('resultBody').innerHTML = md(text);
  current.result = text;
  // В быстром режиме итог — это и есть единственный отчёт, приложений нет
  $('dlFullBtn').hidden = current.project?.mode === 'quick';
  // Итог в карточку: у поручения из задачи отчёт становится результатом этой задачи
  $('resultTask').hidden = !(current.project?.taskId && work);
  const finalMsg = [...current.msgs.values()].find((m) => m.data.kind === 'final');
  finalMsg?.el.remove();
}

// Итог + полные отчёты сотрудников и критика как приложения
function fullDocument() {
  const reports = [...current.msgs.values()].map((m) => m.data).filter((d) => ['work', 'review', 'fix'].includes(d.kind));
  const demote = (t) => t.replace(/^(#{1,4}) /gm, '$1## ');
  return current.result + '\n\n---\n\n# Приложения\n' + reports.map((d, i) =>
    `\n## Приложение ${i + 1}. ${d.name}${d.kind === 'fix' ? ' (доработка)' : ''}${d.assignment ? ` — ${d.assignment}` : ''}\n\n${demote(d.text)}\n`).join('');
}

function download(text, suffix) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  a.download = (current.project?.task || 'result').slice(0, 50).replace(/[\\/:*?"<>|]+/g, '').trim() + suffix + '.md';
  a.click();
}

