// Движок: как агенты думают и действуют. Три способа достучаться до Claude:
//  1) Claude Code на этом компьютере (если в нём выполнен вход) — основной способ.
//     Агенты получают инструменты: поиск в интернете, расчёты на Python, файлы в папке проекта.
//  2) Ключ Claude API (ANTHROPIC_API_KEY в .env) — агенты только пишут текст, без инструментов.
//  3) Тестовый режим (AI_OFFICE_MOCK=1) — ненастоящие ответы, чтобы проверить интерфейс без Claude.

import { spawn, execFile } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';

const AGENT_TIMEOUT_MS = 25 * 60 * 1000;
const SHELL = process.platform === 'win32' ? 'PowerShell' : 'Bash';

// ---------- Какой способ доступен ----------

let client = null;
export const apiKey = () => process.env.ANTHROPIC_API_KEY || '';
const getClient = () => (client ??= new Anthropic({ apiKey: apiKey() }));
export function resetClient() { client = null; }

let cliCheck = null;
export function resetCliCheck() { cliCheck = null; }
export function cliAvailable() {
  cliCheck ??= new Promise((resolve) => {
    execFile('claude', ['auth', 'status'], { env: cleanEnv(), windowsHide: true, timeout: 30_000 }, (_err, stdout) => {
      try { resolve(JSON.parse(stdout).loggedIn === true); } catch { resolve(false); }
    });
  });
  return cliCheck;
}

export async function engineName() {
  if (process.env.AI_OFFICE_MOCK) return 'mock';
  if (await cliAvailable()) return 'cli';
  if (apiKey()) return 'api';
  return null;
}

/** Что умеют агенты при этом способе подключения. */
export function engineCaps(engine) {
  const tools = engine === 'cli' || engine === 'mock';
  return { web: tools, code: tools };
}

/**
 * Спросить агента.
 *  tools — какие инструменты дать: 'web' (поиск и чтение страниц), 'code' (Python и файлы в папке cwd).
 *  Хуки: onDelta(text) — кусок ответа; onTurn(prevText) — промежуточная реплика закончилась, агент берётся за инструменты;
 *        onTool({id, name, input}) — вызвал инструмент; onToolResult({id, error}) — инструмент отработал;
 *        onUsage({in, out, cached, usd}) — сколько токенов ушло на вызов (вход вместе с кэшем, выход, из кэша, оценка в $).
 *  Возвращает итоговый текст ответа.
 */
export async function ask({ system, prompt, model, tools = [], cwd, maxTokens = 32000, signal, ...hooks }) {
  const h = { onDelta() {}, onTurn() {}, onTool() {}, onToolResult() {}, onUsage() {}, ...hooks };
  const engine = await engineName();
  if (engine === 'cli') return runCli({ system, prompt, model, tools, cwd, signal, h });
  if (engine === 'api') return runApi({ system, prompt, model, maxTokens, signal, h });
  if (engine === 'mock') return runMock({ system, prompt, tools, cwd, h });
  throw new Error('Нет доступа к Claude: войдите в Claude Code (claude auth login) или добавьте ключ API.');
}

// ---------- Claude API: только текст ----------

async function runApi({ system, prompt, model, maxTokens, signal, h }) {
  const stream = getClient().messages.stream(
    { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] },
    { signal },
  );
  stream.on('text', (t) => h.onDelta(t));
  const msg = await stream.finalMessage();
  const u = msg.usage || {};
  const cached = u.cache_read_input_tokens || 0;
  h.onUsage({ in: (u.input_tokens || 0) + cached + (u.cache_creation_input_tokens || 0), out: u.output_tokens || 0, cached, usd: null });
  if (msg.stop_reason === 'refusal') throw new Error('Claude отказался выполнять этот запрос.');
  return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

// Расход за весь запуск Claude Code: по всем моделям, которые он вызывал (в том числе для чтения страниц)
function cliUsage(r) {
  const models = Object.values(r.modelUsage || {});
  let inp = 0, out = 0, cached = 0;
  if (models.length) {
    for (const m of models) {
      inp += (m.inputTokens || 0) + (m.cacheReadInputTokens || 0) + (m.cacheCreationInputTokens || 0);
      out += m.outputTokens || 0;
      cached += m.cacheReadInputTokens || 0;
    }
  } else if (r.usage) {
    const u = r.usage;
    cached = u.cache_read_input_tokens || 0;
    inp = (u.input_tokens || 0) + cached + (u.cache_creation_input_tokens || 0);
    out = u.output_tokens || 0;
  } else return null;
  return { in: inp, out, cached, usd: typeof r.total_cost_usd === 'number' ? r.total_cost_usd : null };
}

// ---------- Claude Code: агенты с инструментами ----------

// Переменные родительской сессии Claude (если сервер запущен из неё) не должны влиять на агентов,
// а ключ API из .env — подменять вход в Claude Code.
function cleanEnv() {
  const env = { ...process.env };
  const insideClaude = 'CLAUDECODE' in env;
  for (const k of Object.keys(env)) {
    if (/^CLAUDE/.test(k) && k !== 'CLAUDE_CONFIG_DIR') delete env[k];
  }
  delete env.ANTHROPIC_API_KEY;
  if (insideClaude) delete env.ANTHROPIC_BASE_URL;
  return env;
}

function cliArgs({ model, tools, sysFile }) {
  const names = [];
  const allow = [];
  if (tools.includes('web')) {
    names.push('WebSearch', 'WebFetch');
    allow.push('WebSearch', 'WebFetch');
  }
  if (tools.includes('code')) {
    names.push(SHELL, 'Read', 'Write', 'Edit', 'Glob');
    allow.push(`${SHELL}(python *)`, `${SHELL}(py *)`, `${SHELL}(python3 *)`);
  }
  const args = [
    '-p', '--model', model, '--system-prompt-file', sysFile,
    // Песочница: файловые инструменты — только в папке проекта; без чужих настроек и MCP-серверов;
    // всё, что требует разрешения (запись вне папки, сеть из командной строки и т. п.), запрещается автоматически.
    '--restricted', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
    '--permission-prompts', 'none',
    '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--tools', names.join(','),
  ];
  if (tools.includes('code')) args.push('--permission-mode', 'acceptEdits');
  if (allow.length) args.push('--allowedTools', ...allow); // последним: список занимает все аргументы до конца
  return args;
}

function runCli({ system, prompt, model, tools, cwd, signal, h }) {
  return new Promise((resolve, reject) => {
    const sysFile = join(tmpdir(), `ai-office-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(sysFile, system, 'utf8');
    const child = spawn('claude', cliArgs({ model, tools, sysFile }), {
      cwd, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });

    let stopReason = '';
    const stop = (why) => { stopReason = why; child.kill(); };
    const timer = setTimeout(() => stop('Агент работал дольше 25 минут и был остановлен.'), AGENT_TIMEOUT_MS);
    const onAbort = () => stop('Остановлено.');
    signal?.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      try { unlinkSync(sysFile); } catch {}
    };

    let buf = '';
    let turn = ''; // текст текущей реплики агента
    const turns = [];
    let result = null;
    let errText = '';

    const handle = (ev) => {
      if (ev.type === 'stream_event') {
        const e = ev.event;
        if (e?.type === 'message_start') {
          if (turn.trim()) { turns.push(turn); h.onTurn(turn); }
          turn = '';
        } else if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
          turn += e.delta.text;
          h.onDelta(e.delta.text);
        }
      } else if (ev.type === 'assistant') {
        for (const b of ev.message?.content || []) {
          if (b.type === 'tool_use') h.onTool({ id: b.id, name: b.name, input: b.input || {} });
        }
      } else if (ev.type === 'user' && Array.isArray(ev.message?.content)) {
        for (const b of ev.message.content) {
          if (b.type === 'tool_result') h.onToolResult({ id: b.tool_use_id, error: !!b.is_error });
        }
      } else if (ev.type === 'result') {
        result = ev;
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        handle(ev);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { errText += d; });
    child.on('error', (e) => {
      cleanup();
      reject(e.code === 'ENOENT' ? new Error('Claude Code не найден: установите его и проверьте, что команда claude работает в терминале.') : e);
    });
    child.on('close', () => {
      cleanup();
      if (result) h.onUsage(cliUsage(result));
      if (stopReason) return reject(new Error(stopReason));
      if (!result) return reject(new Error(errText.trim().slice(0, 500) || 'Claude Code завершился без ответа.'));
      if (result.is_error) {
        const m = String(result.result || result.subtype || 'Ошибка Claude Code');
        if (/log ?in/i.test(m)) {
          resetCliCheck();
          return reject(new Error('Claude Code не вошёл в аккаунт: выполните в терминале команду  claude auth login'));
        }
        return reject(new Error(m));
      }
      if (turn.trim()) turns.push(turn);
      resolve(pickFinal(turns, result.result));
    });
    child.stdin.end(prompt, 'utf8');
  });
}

// Итог агента — его последняя реплика. Если она лишь короткая приписка после большого ответа
// (например, «файл сохранён»), берём большой ответ вместе с припиской.
function pickFinal(turns, fallback = '') {
  const last = turns.at(-1) || fallback || '';
  const longest = turns.reduce((a, b) => (b.length > a.length ? b : a), '');
  return last.length < longest.length * 0.25 ? `${longest}\n\n${last}` : last;
}

// ---------- Тестовый режим ----------

async function runMock({ system, prompt = '', tools, cwd, h }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const type = async (text) => {
    for (const ch of text.match(/.{1,6}/gs)) { await sleep(12); h.onDelta(ch); }
  };
  const usage = (text) => h.onUsage({ in: 1500 + system.length, out: Math.ceil(text.length / 3), cached: 900, usd: 0.004 });
  if (system.includes('ТОЛЬКО JSON')) {
    // Разбор замечаний (глубокий режим), выбор одного исполнителя (быстрый) или план команды (обычный)
    // Задача про английский — преподавателю: так в тестовом режиме видно и его, и сводку прогресса
    const english = /английск/i.test(prompt.split('\n\n')[0] || '');
    let plan;
    if (system.includes('"fixes"')) {
      plan = '{"note":"Тест: критик нашёл ошибку в расчёте.","fixes":[{"agent":"engineer","task":"Пересчитай таблицу с исправленной ценой."}]}';
    } else if (english) {
      plan = '{"vision":"Тест: задача про английский.","assignments":[{"agent":"teacher","task":"Составь план занятий."}]}';
    } else if (system.includes('ОДНОГО')) {
      plan = '{"vision":"Тест: один исполнитель.","assignments":[{"agent":"new","name":"Переводчик","title":"Перевод и редактура EN↔RU","emoji":"🌐","role":"Переводит деловые письма.","tools":"none","task":"Переведи текст."}]}';
    } else {
      plan = '{"vision":"Тестовое видение.","assignments":[{"agent":"analyst","task":"Тест 1"},' +
        '{"agent":"new","name":"Маркетолог","title":"Продвижение в соцсетях","emoji":"📣","role":"Знает рекламу.","tools":"web","task":"Тест найма"},' +
        '{"agent":"engineer","task":"Тест 2"}]}';
    }
    await type(plan);
    usage(plan);
    return plan;
  }
  let n = 0;
  const tool = async (name, input, error = false) => {
    const id = `mock${++n}`;
    h.onTool({ id, name, input });
    await sleep(250);
    h.onToolResult({ id, error });
  };
  if (tools.length) {
    const pre = 'Сначала соберу данные и посчитаю.';
    await type(pre);
    h.onTurn(pre);
  }
  if (tools.includes('web')) {
    await tool('WebSearch', { query: 'тестовый поиск' });
    await tool('WebFetch', { url: 'https://example.com/specs' });
    await tool('WebFetch', { url: 'https://example.org/blocked' }, true);
  }
  if (tools.includes('code') && cwd) {
    writeFileSync(join(cwd, 'calc.py'), 'print(2 + 2)\n', 'utf8');
    await tool('Write', { file_path: join(cwd, 'calc.py') });
    writeFileSync(join(cwd, 'result.csv'), '﻿Параметр;Значение\nСкорость;1\n', 'utf8');
    await tool(SHELL, { command: 'python calc.py' });
  }
  // Только тот, кому сводку передали (преподаватель), а не те, кто потом читает его работу
  const got = prompt.includes('Сводка прогресса ученика из раздела') ?'Сводка прогресса ученика получена.\n\n' : '';
  // Материалы задачи, приложенные к поручению, — так в тестовом режиме видно, что они дошли
  const materials = prompt.includes('Материалы клиента из карточки задачи') ? 'Материалы клиента получены.\n\n' : '';
  // Итог директора (и ответ в быстром режиме) предлагает следующий шаг — он уйдёт в карточку задачи
  const next = system.includes('## Следующий шаг') ? '## Следующий шаг\nТест: согласовать итог с руководителем до пятницы.\n\n' : '';
  const text = '## Тестовый ответ\n\n' + got + materials + 'Это **проверка** интерфейса, цена — $100 ([пример](https://example.com/specs)).\n\n' +
    '| Параметр | Значение |\n|---|---|\n| Скорость | 1 |\n\n- пункт со ссылкой https://example.com/raw.\n\n' +
    next + '## Источники\n- [Пример](https://example.com/specs)\n';
  await type(text);
  usage(text);
  return text;
}
