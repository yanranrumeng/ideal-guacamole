/** 调试 3：打印 PDF / DOCX 抽取文本 node tests/debug3.mjs */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLES = path.join(ROOT, 'tests', 'samples');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9415;
const fileUrl = 'file:///' + path.join(ROOT, '刷题练习.html').split(path.sep).join('/').split('/')
  .map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qdrill-dbg3-'));
const edge = spawn(EDGE, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=1280,960', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json()).webSocketDebuggerUrl; } catch { await sleep(150); }
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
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

function extractExpr(fnName, file, name, type) {
  const b64 = fs.readFileSync(file).toString('base64');
  return `(async () => {
  const bin = atob(${JSON.stringify(b64)});
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const f = new File([u8], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} });
  return await ${fnName}(f);
})()`;
}

const pdfText = await ev(extractExpr('extractPdf', path.join(SAMPLES, 'sample-paper.pdf'), 'sample-paper.pdf', 'application/pdf'));
console.log('--- PDF 文本 ---');
console.log(typeof pdfText === 'string' ? pdfText : JSON.stringify(pdfText));
if (typeof pdfText === 'string') {
  const parsed = await ev('JSON.stringify(parseQuestions(' + JSON.stringify(pdfText) + ').questions.map(function(q){return {no:q.no,type:q.type,stem:q.stem.slice(0,40),opts:q.options.length,answer:q.answer,topic:q.topic}}), null, 1)');
  console.log('--- PDF 解析结果 ---');
  console.log(parsed);
}

const docxText = await ev(extractExpr('extractDocx', path.join(SAMPLES, 'sample-paper.docx'), 'sample-paper.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
console.log('--- DOCX 文本 ---');
console.log(typeof docxText === 'string' ? docxText : JSON.stringify(docxText));
if (typeof docxText === 'string') {
  const parsed2 = await ev('JSON.stringify(parseQuestions(' + JSON.stringify(docxText) + ').questions.map(function(q){return {no:q.no,type:q.type,stem:q.stem.slice(0,40),answer:q.answer}}), null, 1)');
  console.log('--- DOCX 解析结果 ---');
  console.log(parsed2);
}
console.log('errors =', JSON.stringify(errors));
ws.close(); edge.kill(); await sleep(300);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
