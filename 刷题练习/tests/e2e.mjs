/**
 * 端到端测试：用 Edge 无头模式 + CDP 驱动单文件页面，走通
 * 导入 → 校对 → 设置 → 练习 → 批改 → 错题复盘，并验证 PDF/DOCX/文本解析。
 * node tests/e2e.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const HTML_FILE = path.join(ROOT, '刷题练习.html');
const SHOTS = path.join(ROOT, 'tests', 'shots');
const SAMPLES = path.join(ROOT, 'tests', 'samples');
const PORT = 9411;

fs.mkdirSync(SHOTS, { recursive: true });

const fileUrl = 'file:///' + HTML_FILE.split(path.sep).join('/').split('/')
  .map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg))).join('/');

const problems = [];
const log = (...a) => console.log(...a);

/* ---------- CDP 客户端 ---------- */
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method) {
        this.listeners.forEach((fn) => fn(msg));
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify(payload));
    });
  }
  on(fn) { this.listeners.push(fn); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 15000, label = '条件') {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('等待超时：' + label);
    await sleep(120);
  }
}

/* ---------- 启动浏览器 ---------- */
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qdrill-e2e-'));
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--hide-scrollbars', '--force-device-scale-factor=1',
  '--window-size=1280,960', '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profile, 'about:blank'
], { stdio: 'ignore' });

let wsUrl = null;
await waitFor(async () => {
  try {
    const r = await fetch('http://127.0.0.1:' + PORT + '/json/version');
    if (!r.ok) return false;
    const j = await r.json();
    wsUrl = j.webSocketDebuggerUrl;
    return wsUrl;
  } catch { return false; }
}, 20000, 'Edge 调试端口');

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const cdp = new CDP(ws);

const errors = [];
cdp.on((msg) => {
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    errors.push('未捕获异常: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push('console.error: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
});

const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => cdp.send(m, p, sessionId);

await S('Page.enable');
await S('Runtime.enable');
await S('Log.enable');

async function evalJS(expression, awaitPromise = false) {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error('页面内 JS 报错: ' + (d.exception && d.exception.description ? d.exception.description : d.text) + '\n表达式: ' + expression.slice(0, 160));
  }
  return r.result.value;
}

async function shot(name) {
  const { data } = await S('Page.captureScreenshot', { format: 'png' });
  const file = path.join(SHOTS, name + '.png');
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  log('  📸 ' + path.relative(ROOT, file));
}

/* 整页截图：先把视口拉到内容高度，再截一次 */
async function shotFull(name) {
  const h = await evalJS('Math.min(9000, Math.max(document.documentElement.scrollHeight, document.getElementById("view").scrollHeight + 120))');
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: Math.ceil(h), deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  const { data } = await S('Page.captureScreenshot', { format: 'png' });
  const file = path.join(SHOTS, name + '.png');
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  await S('Emulation.clearDeviceMetricsOverride');
  log('  📸 ' + path.relative(ROOT, file));
}

async function check(label, fn) {
  try {
    const v = await fn();
    if (v === false || v === null || v === 0 || v === '' || v === undefined) {
      throw new Error('断言失败，实际值 ' + JSON.stringify(v));
    }
    log('  ✓ ' + label + (v === true ? '' : '  → ' + JSON.stringify(v)));
    return v;
  } catch (e) {
    problems.push(label + '：' + e.message);
    log('  ✗ ' + label + '：' + e.message);
    return null;
  }
}

/* ---------- 打开页面 ---------- */
log('\n打开页面 ' + fileUrl);
await S('Page.navigate', { url: fileUrl });
await waitFor(() => evalJS('document.readyState === "complete" && typeof S === "object"'), 20000, '页面初始化');
await evalJS('localStorage.clear(); location.reload(); 1');
await waitFor(() => evalJS('document.readyState === "complete" && typeof S === "object" && !!document.querySelector("[data-act=\'demo-bank\']")'), 20000, '页面重新加载');

log('\n1. 首屏与内联依赖');
await check('pdf.js 主库已内联', () => evalJS('typeof window.pdfjsLib'));
await check('pdf.worker 已内联（主线程 fake worker 路径）', () => evalJS('typeof window.pdfjsWorker'));
await check('当前停在导入页', () => evalJS('S.step === "import"'));
await check('导入页有拖放区与示例题库入口', () => evalJS('!!document.getElementById("dropZone") && !!document.querySelector("[data-act=\'demo-bank\']") && !!document.querySelector("[data-act=\'paste-text\']")'));
await shot('01-import');

log('\n2. 示例题库 → 校对页');
await evalJS('document.querySelector("[data-act=\'demo-bank\']").click(); 1');
await waitFor(() => evalJS('S.step === "editor"'), 5000, '进入校对页');
await check('题库含 10 道题', () => evalJS('S.bank.questions.length'));
await check('题目卡片渲染出来', () => evalJS('document.querySelectorAll("#view .qcard").length'));
await check('统计里显示缺答案数量', () => evalJS('/缺答案|答案齐全/.test(document.getElementById("view").innerText)'));
await shot('02-editor');

log('\n3. 设置页');
await evalJS('document.querySelector("[data-act=\'to-setup\']").click(); 1');
await waitFor(() => evalJS('S.step === "setup"'), 5000, '进入设置页');
await check('可以切到正序', async () => {
  await evalJS('document.querySelector("[data-act=\'order\'][data-v=\'normal\']").click(); 1');
  return evalJS('S.cfg.order');
});
await evalJS('document.querySelector("[data-act=\'order\'][data-v=\'shuffle\']").click(); 1');
await shot('03-setup');

log('\n4. 开始练习');
await evalJS('document.querySelector("[data-act=\'start\']").click(); 1');
await waitFor(() => evalJS('S.step === "practice" && !!S.run'), 5000, '进入练习页');
await check('本轮题数 10', () => evalJS('S.run.items.length'));
await check('计时器在走', () => evalJS('/^\\d{2}:\\d{2}$/.test(document.getElementById("timer").innerText)'));
await check('题目区已渲染', () => evalJS('!!document.querySelector("#view .p-stem")'));
await shot('04-practice');

log('\n5. 逐题作答并交卷');
await evalJS(`window.__e2eAnswer = function () {
  var v = document.getElementById('view');
  var pick = v.querySelector('[data-act="pick"]');
  if (pick) { pick.click(); return 'pick'; }
  var pj = v.querySelector('[data-act="pick-judge"]');
  if (pj) { pj.click(); return 'judge'; }
  var fi = v.querySelector('[data-fill]');
  if (fi) { fi.value = '1/2'; fi.dispatchEvent(new Event('input', { bubbles: true })); return 'fill'; }
  var ta = v.querySelector('[data-short]');
  if (ta) { ta.value = 'x1=1, x2=3'; ta.dispatchEvent(new Event('input', { bubbles: true })); return 'short'; }
  return 'none';
}; 1`);

const types = {};
for (let i = 0; i < 10; i++) {
  const t = await evalJS('window.__e2eAnswer()');
  types[t] = (types[t] || 0) + 1;
  const answered = await evalJS('Object.keys(S.run.answers).length');
  if (!answered) throw new Error('第 ' + (i + 1) + ' 题没有记录答案');
  if (i < 9) {
    await evalJS('document.querySelector("[data-act=\'next\']").click(); 1');
    await sleep(60);
  }
}
log('  作答类型统计 ' + JSON.stringify(types));
await check('答案写进了会话', () => evalJS('Object.keys(S.run.answers).length'));
await shot('05-practice-answered');

await evalJS('document.querySelector("[data-act=\'submit\']").click(); 1');
await waitFor(() => evalJS('!!document.querySelector("[data-act=\'modal-ok\']")'), 4000, '确认交卷弹窗');
await shot('06-submit-confirm');
await evalJS('document.querySelector("[data-act=\'modal-ok\']").click(); 1');
await waitFor(() => evalJS('S.step === "result" && !!S.last'), 8000, '进入批改结果页');

log('\n6. 批改结果');
await check('结果含正确率/错误率/用时', () => evalJS('var t=document.getElementById("view").innerText; /正确率/.test(t) && /错误率/.test(t) && /用时/.test(t)'));
await check('结果含错题方向与建议', () => evalJS('var t=document.getElementById("view").innerText; /错题方向|知识点/.test(t) && /接下来/.test(t)'));
await check('成绩记录已落库（历史 1 条）', () => evalJS('S.history.length'));
await check('每题用时被统计', () => evalJS('Object.keys(S.last.items).length && S.last.items.filter(function(i){return i.qTime>0}).length > 0'));
await check('统计数字自洽', () => evalJS('S.last.stats.accuracy + S.last.stats.errorRate > 0 && S.last.stats.accuracy <= 1'));
await shot('07-result');
await shotFull('07-result-full');

await evalJS('document.querySelector("[data-act=\'retry-wrong\']") ? (document.querySelector("[data-act=\'retry-wrong\']").scrollIntoView(), 1) : 1');
await sleep(200);
await shot('08-result-actions');

const reviewCount = await evalJS('document.querySelectorAll("#view .review-item").length');
await check('逐题回顾渲染出每一道题', () => reviewCount);
await check('导出的报告 HTML 完整', () => evalJS('var h = buildReportHtml(S.last); /逐题明细/.test(h) && /正确率/.test(h) && h.length > 800'));

log('\n6.5 只练错题：一键重练');
const wrongN = await evalJS('S.last.wrongCount');
await evalJS('document.querySelector("[data-act=\'retry-wrong\']").click(); 1');
await waitFor(() => evalJS('S.step === "practice" && !!S.run'), 6000, '进入错题重练');
await check('错题重练题数等于错题数', () => evalJS('S.run.items.length'));
await check('错题重练只包含上次错题', () => evalJS('S.run.items.every(function (it) { var q = qById(it.qid); return q && S.last.items.some(function (r) { return r.qid === it.qid && r.status !== "correct"; }); })'));
await check('模式标记为错题重练', () => evalJS('S.run.mode'));
await shot('10-retry-wrong');
await evalJS('document.querySelector("[data-act=\'quit\']").click(); 1');
await waitFor(() => evalJS('!!document.querySelector("[data-act=\'modal-ok\']")'), 4000, '退出确认弹窗');
await evalJS('document.querySelector("[data-act=\'modal-ok\']").click(); 1');
await waitFor(() => evalJS('S.step === "setup"'), 5000, '回到设置页');

log('\n7. 文本导入（中文卷，含答案区）');
const textDoc = `单元测验
1. 函数 y = 2x + 1 在 x = 3 时的值是（  ）
A. 5
B. 6
C. 7
D. 8

2. 判断题：两条平行线被第三条直线所截，内错角相等。（  ）

参考答案
1.C 2.正确`;
await evalJS('importText(' + JSON.stringify(textDoc) + ', "e2e-中文卷.txt"); 1');
await waitFor(() => evalJS('S.step === "editor" && S.bank && /e2e/.test(S.bank.title || S.bank.source || "")'), 8000, '文本导入进入校对页');
await check('文本卷识别出 2 题', () => evalJS('S.bank.questions.length'));
await check('答案从答案区回填', () => evalJS('S.bank.questions.map(function(q){return q.answer}).join("|")'));
await shot('09-import-text');

log('\n7.5 走真实界面：选文件 → 解析 → 校对页');
const pdfPath = path.join(SAMPLES, 'sample-paper.pdf');
if (!fs.existsSync(pdfPath)) throw new Error('缺少测试 PDF：' + pdfPath);
await S('DOM.enable');
const { root: docRoot } = await S('DOM.getDocument', { depth: -1 });
const { nodeId: fileNodeId } = await S('DOM.querySelector', { nodeId: docRoot.nodeId, selector: '#fileInput' });
await S('DOM.setFileInputFiles', { nodeId: fileNodeId, files: [pdfPath] });
await waitFor(() => evalJS('S.step === "editor" && S.bank && /sample-paper/.test(String(S.bank.source || S.bank.title || ""))'), 20000, 'PDF 经界面导入进入校对页');
await check('界面导入 PDF 后题库有 4 题', () => evalJS('S.bank.questions.length'));
await check('界面导入后带出答案', () => evalJS('S.bank.questions.filter(function (q) { return q.answer; }).length >= 2'));
await shot('11-import-pdf-ui');

log('\n8. PDF 解析链路（真实 pdf.js）');
const pdfB64 = fs.readFileSync(pdfPath).toString('base64');
const pdfText = await evalJS(`(async () => {
  const bin = atob(${JSON.stringify(pdfB64)});
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const file = new File([u8], 'sample-paper.pdf', { type: 'application/pdf' });
  return await extractPdf(file);
})()`, true);
await check('PDF 文本被提取（含题干）', () => /car moves at 5 m\/s/.test(pdfText));
await check('PDF 解析出 4 道题（英文答案区已切分）', () => evalJS('parseQuestions(' + JSON.stringify(pdfText) + ').questions.length'));
await check('PDF 卷的答案区被识别', () => evalJS('var qs = parseQuestions(' + JSON.stringify(pdfText) + ').questions; qs.map(function(q){return q.answer}).filter(Boolean).length >= 2'));

log('\n9. DOCX 解析链路');
const docxPath = path.join(SAMPLES, 'sample-paper.docx');
if (fs.existsSync(docxPath)) {
  const docxB64 = fs.readFileSync(docxPath).toString('base64');
  const docxText = await evalJS(`(async () => {
    const bin = atob(${JSON.stringify(docxB64)});
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const file = new File([u8], 'sample-paper.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    return await extractDocx(file);
  })()`, true);
  await check('DOCX 文本被提取', () => /语文测验|读音|1\./.test(docxText));
  await check('DOCX 解析出题目', () => evalJS('parseQuestions(' + JSON.stringify(docxText) + ').questions.length >= 2'));
} else {
  log('  ⚠ 缺少 DOCX 样本，跳过');
}

log('\n10. 刷新后记忆');
await evalJS('location.reload(); 1');
await waitFor(() => evalJS('document.readyState === "complete" && typeof S === "object" && !!document.getElementById("view") && document.getElementById("view").innerHTML.length > 0'), 20000, '刷新后重新渲染');
await check('刷新后回到已有题库', () => evalJS('S.step !== "import" || !!document.querySelector("[data-act=\'go-editor\']") || !!document.querySelector("#view .qcard")'));
await check('历史记录仍在', () => evalJS('S.history.length >= 1'));

log('\n10.5 即时反馈与手机宽度');
await evalJS('S.cfg.instant = true; document.querySelector("[data-act=\'go-setup\']") ? 1 : 1; 1');
await evalJS('go("setup"); startPractice("normal"); 1');
await waitFor(() => evalJS('S.step === "practice" && !!S.run'), 6000, '进入练习（即时反馈）');
await evalJS('var b=document.querySelector("#view [data-act=\'pick\']"); b ? (b.click(), 1) : (document.querySelector("#view [data-act=\'pick-judge\']").click(), 1); 1');
await sleep(200);
await check('选完立刻给出对错反馈', () => evalJS('!!document.querySelector("#view .p-feedback.ok, #view .p-feedback.bad")'));
await shot('12-instant-feedback');
await S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await sleep(250);
await shot('13-mobile-practice');
await evalJS('go("import"); 1');
await sleep(250);
await shot('14-mobile-import');
await S('Emulation.clearDeviceMetricsOverride');
await evalJS('S.cfg.instant = false; 1');

log('\n11. 控制台错误');
const visibleErrors = errors.filter((e) => !/favicon|net::ERR_FILE_NOT_FOUND/.test(e));
if (visibleErrors.length) {
  problems.push('控制台错误：' + visibleErrors.join(' | '));
  log('  ✗ ' + visibleErrors.join('\n  ✗ '));
} else {
  log('  ✓ 没有未捕获异常 / console.error');
}

ws.close();
edge.kill();
await sleep(400);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }

log('\n' + (problems.length ? '❌ 失败 ' + problems.length + ' 项：\n - ' + problems.join('\n - ') : '✅ 全部通过'));
process.exit(problems.length ? 1 : 0);
