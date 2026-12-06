import { md } from './md.js';

const $ = (id) => document.getElementById(id);
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
};
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let TEAM = {};
let CAPS = {};
let current = null; // { id, es, msgs: Map, project, result }

const KIND_LABEL = { plan: 'План', work: 'Работа', review: 'Проверка', replan: 'Разбор замечаний', fix: 'Доработка', final: 'Итог' };
const STATUS = { running: 'В работе', done: 'Готово', error: 'Ошибка' };
const SKILL_BADGE = { web: '🔎 интернет', code: '🧮 Python' };
const MODE_LABEL = { quick: '⚡ Быстрый режим', standard: '⚖️ Обычный режим', deep: '🔬 Глубокий режим' };
const MODE_ICON = { quick: '⚡ ', deep: '🔬 ' };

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

// ---------- Старт ----------
async function init() {
  const st = await api('/api/status');
  st.team.forEach((t) => (TEAM[t.id] = t));
  const mode = localStorage.getItem('aiOffice.mode');
  if (Object.hasOwn(MODE_LABEL, mode)) document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  setEngine(st.engine, st.caps);
  await loadHistory();
  const id = location.hash.slice(1);
  if (id) openProject(id);
}

function renderTeam() {
  $('team').innerHTML = Object.values(TEAM).map((t) => `
    <li><span class="av" style="--c:${t.color}">${t.emoji}</span>
      <div><b>${t.name}</b><small>${t.title}</small>
        ${t.tools?.length ? `<span class="skills">${t.tools.map((x) =>
          `<em class="${CAPS[x] ? '' : 'off'}" title="${CAPS[x] ? '' : 'Доступно при подключении через Claude Code'}">${SKILL_BADGE[x]}</em>`).join('')}</span>` : ''}
      </div></li>`).join('') +
    `<li class="hire-note"><span class="av" style="--c:#8d857a">＋</span>
      <div><b>Новые специалисты</b><small>Директор нанимает их под задачу: переводчика, юриста, маркетолога…</small></div></li>`;
}

function setEngine(engine, caps = {}) {
  CAPS = caps;
  $('setup').hidden = !!engine;
  $('engine').textContent = {
    cli: '● Claude Code: агенты с инструментами',
    api: '● Claude API: только текст',
    mock: '● Тестовый режим',
  }[engine] || '○ Claude не подключён';
  $('engine').className = 'engine ' + (engine ? 'on' : 'off');
  $('codeOpt').hidden = !caps.code;
  renderTeam();
}

async function loadHistory() {
  const list = await api('/api/projects');
  if (!list.length && !$('taskInput').value) {
    $('taskInput').value = 'Разработать физического идеального робота с ИИ: для чего он, как устроен (механика, сенсоры, вычисления, ИИ), как с ним взаимодействует человек, сколько стоит и как довести его до прототипа.';
  }
  $('history').innerHTML = list.map((p) => `
    <li><a href="#${p.id}" class="${current?.id === p.id ? 'active' : ''}">
      <span class="dot ${p.status}"></span>${MODE_ICON[p.mode] || ''}${esc(p.task.slice(0, 70))}</a></li>`).join('') ||
    '<li class="muted small">Пока пусто</li>';
}

// ---------- Подключение ----------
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
  const r = await api('/api/recheck', { method: 'POST' });
  $('keyErr').textContent = r.engine ? '' : 'Claude Code пока не подключён.';
  setEngine(r.engine, r.caps);
});

// ---------- Новая задача ----------
$('newBtn').addEventListener('click', () => { location.hash = ''; showCompose(); });
$('taskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('taskForm').requestSubmit(); });
$('taskForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('taskErr').textContent = '';
  $('runBtn').disabled = true;
  try {
    const mode = document.querySelector('input[name="mode"]:checked')?.value || 'standard';
    localStorage.setItem('aiOffice.mode', mode);
    const p = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ task: $('taskInput').value, allowCode: $('allowCode').checked, mode }),
    });
    $('taskInput').value = '';
    location.hash = p.id;
  } catch (err) { $('taskErr').textContent = err.message; }
  $('runBtn').disabled = false;
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  id ? openProject(id) : showCompose();
});

function showCompose() {
  current?.es?.close();
  current = null;
  $('project').hidden = true;
  $('compose').hidden = false;
  loadHistory();
  $('taskInput').focus();
}

// ---------- Проект ----------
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
  document.querySelector('.perror')?.remove();
  current = { id, msgs: new Map(), project: null, result: '' };
  const es = new EventSource(`/api/projects/${id}/events`);
  current.es = es;
  es.onmessage = (e) => handle(JSON.parse(e.data));
  es.onerror = () => es.close();
  loadHistory();
}

function handle(ev) {
  const c = current;
  const m = ev.id ? c.msgs.get(ev.id) : null;
  switch (ev.type) {
    case 'snapshot': {
      const p = ev.project;
      if (!p) { $('ptask').textContent = 'Проект не найден'; return; }
      c.project = p;
      $('ptask').textContent = p.task;
      $('pmeta').textContent = new Date(p.createdAt).toLocaleString('ru-RU');
      $('pmode').textContent = MODE_LABEL[p.mode] || MODE_LABEL.standard;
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
  el.className = `msg kind-${data.kind}`;
  el.style.setProperty('--c', data.color || t.color || '#666');
  el.innerHTML = `
    <div class="mhead">
      <span class="av">${esc(data.emoji || t.emoji || '🤖')}</span>
      <b>${esc(data.name)}</b>${data.hired ? '<span class="hired" title="Директор пригласил этого специалиста под задачу">новый</span>' : ''}
      <span class="tag">${KIND_LABEL[data.kind] || ''}</span>
      <span class="muted small model">${esc(data.model || t.model || '')}</span>
      <span class="usage muted small"></span>
      <span class="time muted small"></span>
    </div>
    ${data.assignment ? `<div class="assign"><b>Задание:</b> ${esc(data.assignment)}</div>` : ''}
    <details class="acts" hidden><summary></summary><ul></ul></details>
    <div class="mbody md"></div>
    ${data.kind === 'final' ? '' : '<button class="toggle link small" hidden>Развернуть</button>'}`;
  $('feed').appendChild(el);
  const m = { data: { activity: [], ...data, activity: [...(data.activity || [])] }, el, raf: 0 };
  current.msgs.set(data.id, m);
  const tg = el.querySelector('.toggle');
  tg?.addEventListener('click', () => {
    el.classList.toggle('collapsed');
    tg.textContent = el.classList.contains('collapsed') ? 'Развернуть' : 'Свернуть';
  });
  el.querySelector('.acts').open = !data.done;
  renderMsg(m);
  if (!data.done) el.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

function scheduleRender(m) {
  if (m.raf) return;
  m.raf = requestAnimationFrame(() => { m.raf = 0; renderMsg(m); });
}

function renderActs(m) {
  const { data, el } = m;
  const box = el.querySelector('.acts');
  const list = data.activity || [];
  box.hidden = !list.length;
  if (!list.length) return;
  box.querySelector('summary').textContent = (data.done ? '' : 'Работает: ') + actSummary(list);
  box.querySelector('ul').innerHTML = list.map((a) => {
    const k = ACT[a.kind] || ACT.other;
    return `<li class="act act-${a.kind}${a.error ? ' failed' : ''}"><span>${k.icon}</span><span>${k.html(a)}${a.error ? ' <em class="err">— не удалось</em>' : ''}</span></li>`;
  }).join('');
}

function renderMsg(m) {
  const { data, el } = m;
  const body = el.querySelector('.mbody');
  const nearBottom = innerHeight + scrollY >= document.body.scrollHeight - 120;
  if (!data.done && !data.text) body.innerHTML = `<span class="thinking">${data.activity?.length ? 'работает' : 'думает'}<i>.</i><i>.</i><i>.</i></span>`;
  else body.innerHTML = md(data.text) + (data.done ? '' : '<span class="caret"></span>');
  el.classList.toggle('working', !data.done);
  if (data.done && data.endedAt && data.startedAt) {
    el.querySelector('.time').textContent = fmtDuration(data.endedAt - data.startedAt);
  }
  if (data.usage) {
    const u = el.querySelector('.usage');
    u.textContent = usageText(data.usage);
    u.title = usageTitle(data.usage);
  }
  if (data.done && !m.closedOnce) {
    m.closedOnce = true;
    el.querySelector('.acts').open = false;
    const tg = el.querySelector('.toggle');
    if (tg && data.kind !== 'plan') {
      // Готовую работу сворачиваем, чтобы лента читалась
      el.classList.add('collapsed');
      tg.hidden = false;
    }
  }
  renderActs(m);
  if (!data.done && nearBottom) scrollTo({ top: document.body.scrollHeight });
}

const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
};

function updatePipeline() {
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
    `<li><a href="/api/projects/${current.id}/files/${path(f.name)}">${esc(f.name)}</a> <span class="muted small">${size(f.size)}</span></li>`).join('');
}

function setStatus(status, error) {
  $('pstatus').textContent = STATUS[status] || status;
  $('pstatus').className = 'badge ' + status;
  $('stopBtn').hidden = status !== 'running';
  let e = document.querySelector('.perror');
  if (status === 'error' && error) {
    if (!e) { e = document.createElement('p'); e.className = 'perror err'; $('feed').after(e); }
    e.textContent = 'Ошибка: ' + error;
  } else e?.remove();
}

function showResult(text) {
  $('result').hidden = false;
  $('resultBody').innerHTML = md(text);
  current.result = text;
  // В быстром режиме итог — это и есть единственный отчёт, приложений нет
  $('dlFullBtn').hidden = current.project?.mode === 'quick';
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

$('stopBtn').addEventListener('click', () => api(`/api/projects/${current.id}/stop`, { method: 'POST' }));
$('copyBtn').addEventListener('click', async () => {
  await navigator.clipboard.writeText(current.result || '');
  $('copyBtn').textContent = 'Скопировано';
  setTimeout(() => ($('copyBtn').textContent = 'Копировать'), 1500);
});
$('dlBtn').addEventListener('click', () => download(current.result || '', ''));
$('dlFullBtn').addEventListener('click', () => download(fullDocument(), ' (с приложениями)'));

init();
