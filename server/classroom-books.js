import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { BOOKS } from '../src/classroom/course.js';

function locate(key) {
  const home = homedir();
  const choices = key === 'english' ? [
    process.env.CLASSROOM_ENGLISH_FILE,
    join(home, 'Desktop', 'english file', "English File 5th Elementary - Student's Book.pdf"),
    join(home, 'OneDrive', 'Desktop', 'english file', "English File 5th Elementary - Student's Book.pdf"),
  ] : [process.env.CLASSROOM_WORD_SKILLS, join(home,'Downloads','Oxford_Word_Skills_Elementary.pdf')];
  return choices.find(path => path && existsSync(path) && statSync(path).isFile());
}

export class ClassroomBooks {
  constructor(dataDir) {
    this.indexFile = join(dataDir,'book-pages.json');
    this.mtime = -1;
    this.index = {};
    this.verified = new Map();
  }
  refresh() {
    const stamp = existsSync(this.indexFile) ? statSync(this.indexFile).mtimeMs : 0;
    if (stamp === this.mtime) return;
    try { this.index = stamp ? JSON.parse(readFileSync(this.indexFile,'utf8')) : {}; }
    catch { this.index = {}; }
    this.mtime = stamp;
    this.verified.clear();
  }
  status() {
    this.refresh();
    return Object.fromEntries(Object.keys(BOOKS).map(key => {
      const path = locate(key);
      return [key,{ available:!!path, indexed:!!path && this.index[key]?.size === statSync(path).size }];
    }));
  }
  async context(lesson, activeBook) {
    this.refresh();
    const key = Object.hasOwn(BOOKS, activeBook) ? activeBook : 'english';
    const path = locate(key);
    const entry = this.index[key];
    if (!path || !entry) return '';
    const stat = statSync(path);
    if (entry.size !== stat.size) return '';
    const identity = `${path}|${stat.mtimeMs}|${entry.sha256}`;
    if (!this.verified.has(identity)) {
      this.verified.set(identity, (async () => {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        return hash.digest('hex') === entry.sha256;
      })().catch(() => false));
    }
    if (!await this.verified.get(identity)) return '';
    const start = lesson[key].page;
    return [start,start+1].map(page => {
      const text = entry.pages?.[page];
      return typeof text === 'string' && text ? `${BOOKS[key].title}, печатная стр. ${page}\n${text.slice(0, 2900)}` : '';
    }).filter(Boolean).join('\n\n');
  }
  serve(req,res,key) {
    const path = Object.hasOwn(BOOKS,key) && locate(key);
    if (!path) {
      res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Локальный учебник не найден.');
      return;
    }
    const size = statSync(path).size;
    const headers = {'Content-Type':'application/pdf','Content-Disposition':'inline','Accept-Ranges':'bytes','Cache-Control':'private, no-cache'};
    let start = 0, end = size - 1, status = 200;
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (match && (match[1] || match[2])) {
        start = match[1] ? Number(match[1]) : Math.max(0,size - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]),size - 1) : size - 1;
      }
      if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
        res.writeHead(416,{'Content-Range':`bytes */${size}`}).end(); return;
      }
      status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    res.writeHead(status,{...headers,'Content-Length':end - start + 1});
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(path,{start,end});
    stream.on('error',() => res.destroy());
    res.on('close',() => stream.destroy());
    stream.pipe(res);
  }
}
