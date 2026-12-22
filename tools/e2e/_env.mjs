// E2E 공통 환경 — Playwright 위치(PW)·저장소 루트·캡처 폴더를 한곳에서 정하고, 서버 없이 저장소를 http://jrp.test/ 로 응답한다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pw = await import(process.env.PW || 'playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = 'http://jrp.test/';
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'jrp-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.gz': 'application/gzip', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.woff2': 'font/woff2' };

/* 정적 서버 대신 저장소 파일을 직접 응답한다 — 포트 충돌·서버 실행이 없다. 외부 요청은 막는다(GA 등) */
async function serve(context) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin + '/' !== BASE) return route.abort();
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
}

/* chromium.launch() 와 같은 모양 — 새 컨텍스트·페이지마다 위 응답 규칙을 건다 */
export const chromium = {
  async launch(opts) {
    const b = await pw.chromium.launch(opts);
    /* 기본은 '이미 써 본 상담자 PC'(질문형 시작 안 뜸·바로 열기 꺼짐). 처음 여는 학생 화면은 { fresh: true } 로 연다 */
    const newContext = async o => {
      const { fresh, ...opt } = o || {};
      const c = await b.newContext(opt); await serve(c);
      if (!fresh) await c.addInitScript(() => { try { localStorage.setItem('jrp.onb', 'done'); localStorage.setItem('jrp.resume', 'off'); } catch (e) {} });
      return c;
    };
    return {
      newContext,
      newPage: async o => (await newContext(o)).newPage(),
      close: () => b.close(),
      version: () => b.version(),
    };
  },
};

export const E2E = { ROOT, BASE, SHOTS };
