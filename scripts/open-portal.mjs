// Открывает портал со всеми разделами этого компьютера — английским, ИИ-офисом, «Учительской»
// и «Рабочим центром» — одним действием (его вызывает «Открыть портал.cmd»).
// Сервер уже работает — просто открываем браузер. Нет — собираем портал,
// запускаем сервер в этом окне и открываем браузер, когда он готов.
// Флаг --no-browser — для проверки без открытия браузера.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = 3300;
const address = `http://localhost:${PORT}/`;
const noBrowser = process.argv.includes('--no-browser');

/** true — портал отвечает, false — порт свободен; ошибка — порт занят чем-то другим. */
async function running() {
  let res;
  try {
    res = await fetch(`http://127.0.0.1:${PORT}/api/status`, { signal: AbortSignal.timeout(3000) });
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false;
    throw e;
  }
  const data = await res.json().catch(() => null);
  if (!data || !('engine' in data)) throw new Error(`Порт ${PORT} занят другим приложением.`);
  return true;
}

function openBrowser() {
  if (noBrowser) return;
  spawn(join(process.env.SystemRoot, 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', address],
    { stdio: 'ignore', detached: true, windowsHide: true }).unref();
}

if (await running()) {
  console.log(`Портал уже запущен: ${address}`);
  openBrowser();
  process.exit(0);
}

console.log('Собираю портал…');
// npm на Windows — это npm.cmd, его запускают только через оболочку; команда — одной строкой
const build = spawnSync('npm run build', { cwd: root, stdio: 'inherit', shell: true });
if (build.status !== 0) {
  console.error('Сборка портала не удалась.');
  process.exit(1);
}

const server = spawn(process.execPath, [join(root, 'server', 'server.js')], {
  cwd: root, stdio: 'inherit', env: { ...process.env, PORT: String(PORT) },
});
server.on('exit', (code) => process.exit(code ?? 0));

let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
  ready = await running().catch(() => false);
  if (!ready) await delay(500);
}
if (!ready) {
  console.error('Сервер портала не ответил за 30 секунд.');
  server.kill();
  process.exit(1);
}

console.log(`\nПортал открыт: ${address}`);
console.log('Не закрывайте это окно, пока работаете с порталом. Закроете — разделы компьютера остановятся.\n');
openBrowser();
