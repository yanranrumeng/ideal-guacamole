/** 调试：练习页选项丢失 node tests/debug.mjs */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9413;
const fileUrl = 'file:///' + path.join(ROOT, '刷题练习.html').split(path.sep).join('/').split('/')
  .map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qdrill-dbg-'));
const edge = spawn(EDGE, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=1280,960', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try {
    const j = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json();
    wsUrl = j.webSocketDebuggerUrl;
  } catch { await sleep(150); }
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    consoleErrors.push('EXC: ' + (d.exception?.description || d.text));
  }
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Page.enable'); await S('Runtime.enable');
const ev = async (expr) => {
  const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) return 'ERR ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await S('Page.navigate', { url: fileUrl });
for (let i = 0; i < 100; i++) { if (await ev('document.readyState === "complete" && typeof S === "object"')) break; await sleep(150); }
await ev('localStorage.clear(); 1');
await ev('document.querySelector("[data-act=\'demo-bank\']").click(); 1');
await sleep(200);
await ev('document.querySelector("[data-act=\'to-setup\']").click(); 1');
await sleep(200);

const snap = await ev(`(function () {
  var q = S.bank.questions[0];
  var before = q.options.length;
  var bankId = S.bank.id;
  startPractice('normal');
  var after = S.bank.questions[0].options.length;
  return {
    before: before, after: after, sameObj: S.bank.questions[0] === q, bankIdSame: S.bank.id === bankId,
    item: S.run.items[0],
    bank0opts: S.bank.questions[0].options.length,
    runItems: S.run.items.length
  };
})()`);
console.log('snapshot =', JSON.stringify(snap, null, 1));
console.log('errors =', JSON.stringify(consoleErrors));
ws.close(); edge.kill(); await sleep(300);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
