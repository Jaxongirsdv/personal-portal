import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const portal = dirname(dirname(fileURLToPath(import.meta.url)));
const address = 'http://localhost:3300/#/classroom';

async function isReady() {
  let response;
  try {
    response = await fetch('http://127.0.0.1:3300/api/classroom/session', { signal:AbortSignal.timeout(8000) });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw error;
  }
  const session = await response.json().catch(() => null);
  if (!response.ok || !Number.isInteger(session?.current) || !session.books)
    throw new Error('На порту 3300 уже запущена другая версия приложения. Закрой её и снова открой учительскую.');
  return true;
}

async function startPortal() {
  if (await isReady()) return;
  if (!existsSync(join(portal,'dist','index.html')))
    throw new Error('Сначала собери «Личный портал» командой npm run build в его папке.');
  const server = spawn(process.execPath, [join(portal,'server','server.js')], {
    cwd:portal, env:{...process.env,PORT:'3300'}, detached:true, windowsHide:true, stdio:'ignore',
  });
  let startError;
  server.on('error', error => { startError=error; });
  server.unref();
  for (let i=0; i<40; i++) {
    if (startError) throw startError;
    if (await isReady()) return;
    if (server.exitCode !== null) break;
    await delay(250);
  }
  throw new Error('Учительская не запустилась. Открой терминал в папке портала и запусти npm run office, чтобы увидеть сообщение сервера.');
}

try {
  await startPortal();
  if (process.argv.includes('--no-browser')) console.log(address);
  else {
    const browser = spawn(join(process.env.SystemRoot,'System32','rundll32.exe'), ['url.dll,FileProtocolHandler',address], {
      detached:true, windowsHide:true, stdio:'ignore',
    });
    await new Promise((resolve,reject)=>{ browser.once('spawn',resolve); browser.once('error',reject); });
    browser.unref();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
