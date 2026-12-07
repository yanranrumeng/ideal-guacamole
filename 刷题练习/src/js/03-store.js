/* =============================================================================
   03 存储层：题库 / 练习记录 / 未完成会话 / 示例题库
   ========================================================================== */

var KEY_BANK = 'qdrill.bank.v1';
var KEY_HIST = 'qdrill.hist.v1';
var KEY_SESSION = 'qdrill.session.v1';
var APP_TAG = '刷题机';
var APP_VERSION = 1;

function newBank(title, source, rawText, questions) {
  return {
    id: uid('bank'),
    app: APP_TAG,
    version: APP_VERSION,
    title: title || '未命名题库',
    source: source || '',
    rawText: rawText || '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    questions: questions || []
  };
}

function loadBank() {
  var b = lsGet(KEY_BANK, null);
  if (!b || !b.questions || !b.questions.length) return null;
  return normalizeBank(b);
}

function saveBank() {
  if (!S.bank) return false;
  S.bank.updatedAt = Date.now();
  return lsSet(KEY_BANK, S.bank);
}

var saveBankSoon = debounce(function () { saveBank(); }, 600);

function clearBank() {
  S.bank = null;
  lsDel(KEY_BANK);
  clearSession();
}

function loadHistory() {
  var h = lsGet(KEY_HIST, []);
  return Array.isArray(h) ? h : [];
}

function saveHistory() {
  lsSet(KEY_HIST, S.history.slice(0, 30));
}

function pushHistory(rec) {
  S.history.unshift(rec);
  S.history = S.history.slice(0, 30);
  saveHistory();
}

function loadSession() {
  var s = lsGet(KEY_SESSION, null);
  if (!s || !s.run || !s.run.items || !s.run.items.length) return null;
  return s;
}

function saveSession() {
  if (!S.run || S.run.submitted) return;
  lsSet(KEY_SESSION, {
    run: S.run,
    bankId: S.bank ? S.bank.id : '',
    bankTitle: S.bank ? S.bank.title : ''
  });
}

function clearSession() { lsDel(KEY_SESSION); }

/* ---------- 规范化 / 校验 ---------- */

var QD_VALID_TYPES = { choice: 1, judge: 1, fill: 1, short: 1 };

function normalizeBank(b) {
  if (!b || typeof b !== 'object') return b;
  b.questions = (b.questions || []).map(function (q, i) {
    var type = QD_VALID_TYPES[q.type] ? q.type : 'short';
    var opts = (q.options || []).filter(function (o) { return o && o.key && o.text != null; }).map(function (o) {
      return { key: String(o.key).toUpperCase().slice(0, 1), text: String(o.text) };
    });
    return {
      id: q.id || ('q' + (i + 1)),
      seq: i + 1,
      no: q.no != null ? q.no : i + 1,
      section: q.section || '',
      stem: String(q.stem || ''),
      options: type === 'choice' ? opts : [],
      answer: String(q.answer || ''),
      explain: String(q.explain || ''),
      topic: q.topic || '未分类',
      type: type,
      blanks: Math.max(1, parseInt(q.blanks, 10) || 1),
      answerSrc: q.answerSrc || ''
    };
  });
  b.id = b.id || uid('bank');
  b.title = b.title || '未命名题库';
  b.createdAt = b.createdAt || Date.now();
  b.updatedAt = Date.now();
  return b;
}

function bankToJson() {
  if (!S.bank) return '';
  return JSON.stringify({
    app: APP_TAG,
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    title: S.bank.title,
    source: S.bank.source,
    questions: S.bank.questions
  }, null, 2);
}

function bankFromJson(text) {
  var obj;
  try { obj = JSON.parse(text); }
  catch (e) { throw new Error('不是有效的 JSON 文件'); }
  if (Array.isArray(obj)) obj = { title: '导入题库', questions: obj };
  if (!obj || !Array.isArray(obj.questions) || !obj.questions.length) {
    throw new Error('文件里没有找到题目（缺少 questions 数组）');
  }
  obj.questions.forEach(function (q) {
    if (!q || !q.stem) throw new Error('有题目缺少题干，无法导入');
  });
  return normalizeBank(newBank(obj.title || '导入题库', obj.source || 'json', '', obj.questions));
}

/* ---------- 示例题库 ---------- */

function sampleBank() {
  var qs = [
    {
      no: 1, type: 'choice', topic: '方程与不等式',
      stem: '方程 x² − 5x + 6 = 0 的两根之和是（  ）',
      options: [
        { key: 'A', text: '5' }, { key: 'B', text: '−5' },
        { key: 'C', text: '6' }, { key: 'D', text: '1' }
      ],
      answer: 'A',
      explain: '由根与系数的关系，两根之和 = −b/a = 5。'
    },
    {
      no: 2, type: 'judge', topic: '方程与不等式',
      stem: '若 a > b，则 a² > b²。',
      options: [], answer: '错误',
      explain: '反例：a = 1，b = −2，此时 a > b，但 a² = 1 < b² = 4。'
    },
    {
      no: 3, type: 'fill', topic: '三角函数', blanks: 1,
      stem: 'sin 30° 的值是 ______。',
      options: [], answer: '1/2',
      explain: '30° 角所对的直角边是斜边的一半，因此 sin 30° = 1/2。'
    },
    {
      no: 4, type: 'choice', topic: '函数与导数',
      stem: '下列函数中，定义域为 R 的是（  ）',
      options: [
        { key: 'A', text: 'y = 1/x' }, { key: 'B', text: 'y = √x' },
        { key: 'C', text: 'y = x² + 1' }, { key: 'D', text: 'y = ln x' }
      ],
      answer: 'C',
      explain: 'A 中 x ≠ 0；B 中 x ≥ 0；D 中 x > 0；只有 C 对任意实数都有意义。'
    },
    {
      no: 5, type: 'fill', topic: '数列', blanks: 1,
      stem: '等差数列 1，4，7，… 的第 10 项是 ______。',
      options: [], answer: '28',
      explain: '首项 a₁ = 1，公差 d = 3，a₁₀ = 1 + 9 × 3 = 28。'
    },
    {
      no: 6, type: 'choice', topic: '概率与统计',
      stem: '同时抛掷两枚均匀硬币，至少出现一个正面的概率是（  ）',
      options: [
        { key: 'A', text: '1/4' }, { key: 'B', text: '1/2' },
        { key: 'C', text: '3/4' }, { key: 'D', text: '1' }
      ],
      answer: 'C',
      explain: '总情况 4 种，只有“反反”不符合，故概率 = 3/4。'
    },
    {
      no: 7, type: 'judge', topic: '平面几何',
      stem: '两条直线被第三条直线所截，同位角一定相等。',
      options: [], answer: '错误',
      explain: '只有两直线平行时，同位角才相等，缺少“平行”这一条件。'
    },
    {
      no: 8, type: 'short', topic: '方程与不等式',
      stem: '解方程 x² − 4x + 3 = 0，并写出简要过程。',
      options: [], answer: 'x₁ = 1，x₂ = 3',
      explain: '因式分解得 (x − 1)(x − 3) = 0，所以 x = 1 或 x = 3。'
    },
    {
      no: 9, type: 'choice', topic: '英语语法',
      stem: 'She ______ to school by bike every day.',
      options: [
        { key: 'A', text: 'go' }, { key: 'B', text: 'goes' },
        { key: 'C', text: 'going' }, { key: 'D', text: 'gone' }
      ],
      answer: 'B',
      explain: '一般现在时、第三人称单数，动词要用 goes。'
    },
    {
      no: 10, type: 'fill', topic: '力学', blanks: 1,
      stem: '物体做匀速直线运动，速度为 5 m/s，10 s 内通过的路程是 ______ m。',
      options: [], answer: '50',
      explain: 's = v·t = 5 × 10 = 50 m。'
    }
  ];
  var bank = newBank('示例题库 · 初中数学与英语混合', '示例数据', '', qs);
  bank.demo = true;
  return bank;
}
