/** 调试 2：作答后导航按钮 node tests/debug2.mjs */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9414;
const fileUrl = 'file:///' + path.join(ROOT, '刷题练习.html').split(path.sep).join('/').split('/')
  .map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qdrill-dbg2-'));
const edge = spawn(EDGE, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=1280,960', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json()).webSocketDebuggerUrl; } catch { await sleep(150); }
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
});
const send = (method, params = {}, sid) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sid ? { sessionId: sid } : {}) })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Page.enable'); await S('Runtime.enable');
const ev = async (expr) => {
  const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) return 'ERR ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
  return r.result.value;
};
await S('Page.navigate', { url: fileUrl });
for (let i = 0; i < 100; i++) { if (await ev('document.readyState === "complete" && typeof S === "object"')) break; await sleep(150); }
await ev('localStorage.clear(); 1');
await ev('document.querySelector("[data-act=\'demo-bank\']").click(); 1'); await sleep(250);
await ev('document.querySelector("[data-act=\'to-setup\']").click(); 1'); await sleep(200);
await ev('document.querySelector("[data-act=\'start\']").click(); 1'); await sleep(300);
const st0 = await ev('({step:S.step, idx:S.run && S.run.idx, n:S.run && S.run.items.length, acts:[].map.call(document.querySelectorAll("#view [data-act]"), function(e){return e.getAttribute("data-act");})})');
console.log('before answer =', JSON.stringify(st0));
const t = await ev(`window.__ans = function(){var v=document.getElementById('view');var p=v.querySelector('[data-act="pick"]');if(p){p.click();return 'pick';}var pj=v.querySelector('[data-act="pick-judge"]');if(pj){pj.click();return 'judge';}return 'none';}; __ans()`);
await sleep(250);
const st1 = await ev('({type:' + JSON.stringify(t) + ', idx:S.run && S.run.idx, n:S.run && S.run.items.length, answers:Object.keys(S.run.answers), acts:[].map.call(document.querySelectorAll("#view [data-act]"), function(e){return e.getAttribute("data-act");}), item:S.run.items[0], q:(function(){var q=qById(S.run.items[0].qid); return q ? {id:q.id, type:q.type, opts:q.options, stem:String(q.stem).slice(0,20)} : null;})()})');
console.log('after answer =', JSON.stringify(st1, null, 1));
console.log('errors =', JSON.stringify(errors));
ws.close(); edge.kill(); await sleep(300);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
