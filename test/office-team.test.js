// Преподаватель английского и сводка прогресса: работа команды в тестовом режиме, без Claude.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.AI_OFFICE_MOCK = '1';
const { runProject } = await import('../server/office.js');
const { WORKERS, TEAM } = await import('../server/team.js');

const workdir = mkdtempSync(join(tmpdir(), 'ai-office-office-'));
test.after(() => rmSync(workdir, { recursive: true, force: true }));

const SUMMARY = '- Уровень по урокам: A1.\n- Трудные слова (сколько раз забывал): hello — привет (4).';

async function run(fields) {
  const project = { id: 'test', mode: 'quick', allowCode: false, messages: [], result: null, ...fields };
  await runProject(project, () => {}, new AbortController().signal, { workdir });
  return project;
}

test('в команде есть преподаватель английского, без инструментов', () => {
  const teacher = WORKERS.find((w) => w.id === 'teacher');
  assert.ok(teacher, 'постоянный сотрудник');
  assert.deepEqual(teacher.tools, [], 'ему нужен только текст');
  assert.ok(TEAM.includes(teacher), 'виден в списке команды в разделе');
});

test('задачу про английский берёт преподаватель, и сводку получает он', async () => {
  const p = await run({ task: 'Составь план занятий английским на неделю', english: SUMMARY });
  const work = p.messages.find((m) => m.kind === 'work');

  assert.equal(work.agent, 'teacher');
  assert.match(work.text, /Сводка прогресса ученика получена/);
  assert.match(p.result, /Сводка прогресса ученика получена/, 'в быстром режиме его ответ и есть итог');
});

test('без галочки сводки нет — преподаватель работает без неё', async () => {
  const p = await run({ task: 'Составь план занятий английским на неделю' });
  const work = p.messages.find((m) => m.kind === 'work');

  assert.equal(work.agent, 'teacher');
  assert.doesNotMatch(work.text, /Сводка прогресса/);
});

test('другим сотрудникам сводка не передаётся', async () => {
  const p = await run({ task: 'Сравни три CRM для малого бизнеса', mode: 'standard', english: SUMMARY });
  const works = p.messages.filter((m) => m.kind === 'work');

  assert.ok(works.length > 1);
  assert.ok(works.every((m) => m.agent !== 'teacher'));
  for (const m of p.messages) assert.doesNotMatch(m.text, /Сводка прогресса ученика получена/, m.name);
});
