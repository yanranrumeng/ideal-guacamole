/* =============================================================================
   01 解析核心
   把试卷文本拆成题目：题号 / 题干 / 选项 / 答案 / 解析 / 知识点
   纯函数，无 DOM 依赖，便于单元测试
   ========================================================================== */

var QD_MAX_STEM = 4000;

function toHalf(s) {
  if (s == null) return '';
  return String(s)
    .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    })
    .replace(/\uFF0E/g, '.')
    .replace(/\uFF08/g, '(')
    .replace(/\uFF09/g, ')')
    .replace(/\uFF1A/g, ':')
    .replace(/[\u3000\u00A0]/g, ' ');
}

/* ---------- 文本清洗 ---------- */

var QD_ARTIFACTS = [
  /^第\s*\d+\s*页(\s*[,，]?\s*共\s*\d+\s*页)?$/,
  /^共\s*\d+\s*页(\s*第\s*\d+\s*页)?$/,
  /^[-—–~]?\s*\d{1,3}\s*[-—–~]?$/,
  /^[（(]?\s*第\s*\d+\s*页\s*[)）]?$/,
  /^绝密[★☆]?[·.]?\s*启用前$/,
  /^[·•.\-—–_]{3,}$/,
  /^(密封线|装订线|姓名|班级|考号|学号)\s*[:：]?$/,
  /^[A-Za-z0-9\s]{0,2}$/
];

function qdIsArtifact(t) {
  for (var i = 0; i < QD_ARTIFACTS.length; i++) {
    if (QD_ARTIFACTS[i].test(t)) return true;
  }
  return false;
}

function qdCleanLines(lines) {
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/[ \t]+$/, '').replace(/^\u0001/, '');
    var t = line.trim();
    if (!t) { out.push(''); continue; }
    if (t.length <= 32 && qdIsArtifact(t)) continue;
    out.push(t);
  }
  return out;
}

/* ---------- 答案区 ---------- */

function qdSplitAnswerKey(text) {
  var lines = text.split('\n');
  var idx = -1;
  var re = /^(参考答案|标准答案|答案与解析|答案解析|参考答案与解析|参考答案及解析|答案及评分标准|参考答案及评分标准|答案)\s*[:：]?$/;
  var reEn = /^(answer\s*key|answer\s*sheet|answers?|keys?)\s*[:：]?$/i;
  for (var i = 6; i < lines.length; i++) {
    var line = lines[i].trim();
    if (re.test(line) || reEn.test(line)) { idx = i; break; }
  }
  if (idx < 0) return { body: text, key: '' };
  return { body: lines.slice(0, idx).join('\n'), key: lines.slice(idx + 1).join('\n') };
}

function qdParseAnswerKey(keyText) {
  var map = {};
  if (!keyText) return map;
  var lines = String(keyText).split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    if (/^(解析|分析|详解|点评|考点|解题思路)/.test(line)) continue;

    // 1-5 ABCDA / 1~5 A
    var rm = line.match(/^(\d{1,3})\s*[-~—–至]\s*(\d{1,3})\s*[.、:：]?\s*([A-Ha-h]+)$/);
    if (rm) {
      var a = +rm[1], b = +rm[2], rest = rm[3].replace(/[\s,，;；、]/g, '').toUpperCase();
      if (b >= a && b - a <= 200 && rest.length === b - a + 1) {
        for (var k = 0; k <= b - a; k++) map[a + k] = rest.charAt(k);
        continue;
      }
    }

    // 「1.A 2.B 3.错误」「5.1/2 6.28」这类一行多题，按「空格 + 题号」切开
    var segs = line.split(/\s+(?=\d{1,3}\s*[.、:：)）])/);
    for (var j = 0; j < segs.length; j++) {
      var m = segs[j].trim().match(/^(\d{1,3})\s*[.、:：)）]\s*([\s\S]{0,200})$/);
      if (m) {
        var val = (m[2] || '').trim().replace(/[;；、,，]+$/, '');
        // N / 无 / 略 这类占位符表示「本题没有标准答案」
        if (val && !/^(n|none|null|-|—|无|略|空|待定)$/i.test(val)) map[+m[1]] = val;
      }
    }
  }
  return map;
}

/* ---------- 结构切分 ---------- */

var QD_Q1 = /^(\d{1,3})\s*[.、．)）]\s*/;
var QD_Q2 = /^第\s*(\d{1,3})\s*题[\s.、:：)）]*/;
var QD_SEC = /^((?:第\s*[一二三四五六七八九十百零0-9]{1,4}\s*(?:部分|大题|章|节|单元|模块))|[一二三四五六七八九十]{1,3}\s*[、.．])\s*(.{0,36})$/;

function qdMatchQStart(t) {
  var m = t.match(QD_Q1);
  if (m) return { no: parseInt(m[1], 10), rest: t.slice(m[0].length) };
  m = t.match(QD_Q2);
  if (m) return { no: parseInt(m[1], 10), rest: t.slice(m[0].length) };
  return null;
}

function qdIsSectionLine(t) {
  if (t.length > 44) return false;
  var m = t.match(QD_SEC);
  if (!m) return false;
  var rest = (m[2] || '').trim();
  if (/^\d/.test(rest)) return false;
  if (/[。；;,，]$/.test(rest)) return false;
  if (/[（(]\s*$/.test(rest)) return false;
  return true;
}

function qdNormalizeSection(t) {
  var s = t.replace(/[（(][^）)]*\d+\s*分[^）)]*[)）]/g, '');
  s = s.replace(/[（(][^）)]*共\s*\d+\s*分[^）)]*[)）]/g, '');
  return s.replace(/\s+/g, ' ').trim();
}

function qdSplitBlocks(lines) {
  var blocks = [];
  var cur = null;
  var section = '';
  var lastNo = 0;

  function flush() {
    if (cur) {
      var joined = cur.lines.join('').trim();
      if (joined) blocks.push(cur);
      cur = null;
    }
  }

  for (var i = 0; i < lines.length; i++) {
    var t = lines[i].trim();
    if (!t) { if (cur) cur.lines.push(''); continue; }

    if (qdIsSectionLine(t)) {
      flush();
      section = qdNormalizeSection(t);
      lastNo = 0;
      continue;
    }

    var m = qdMatchQStart(t);
    if (m) {
      var n = m.no;
      var ok = false;
      if (!cur) ok = blocks.length === 0 ? n <= 3 : (n > lastNo && n <= lastNo + 12);
      else ok = (n > lastNo && n <= lastNo + 12) || (n === 1 && lastNo > 3);
      if (ok) {
        flush();
        cur = { no: n, section: section, lines: [m.rest] };
        lastNo = n;
        continue;
      }
    }

    if (cur) cur.lines.push(t);
  }
  flush();
  return blocks;
}

/* ---------- 文本行合并 ---------- */

function qdJoinLines(lines) {
  var out = '';
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i].trim();
    if (!l) { if (out && !/\n$/.test(out)) out += '\n'; continue; }
    if (!out) { out = l; continue; }
    var prev = out.charAt(out.length - 1);
    if (prev === '\n') { out += l; continue; }
    var isSub = /^[（(]\s*[0-9一二三四五六七八九十]{1,2}\s*[)）]|^[①②③④⑤⑥⑦⑧⑨⑩]|^[ⅠⅡⅢⅣⅤ]|^[·•]\s*\d/.test(l);
    if (isSub) out += '\n' + l;
    else if (/[\u4e00-\u9fff，。；：、？！）】》”]$/.test(prev) || /^[\u4e00-\u9fff（【《“]/.test(l)) out += l;
    else out += ' ' + l;
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- 内联答案 ---------- */

function qdExtractInline(text) {
  var t = text;
  var answer = '';
  var explain = '';

  var m = t.match(/[【\[]\s*(?:答案|正确答案|参考答案)\s*[】\]]\s*[:：]?\s*([^\n【\[]*)/);
  if (m) { answer = m[1].trim(); t = t.replace(m[0], ''); }
  else {
    var m2 = t.match(/(?:^|\n)\s*(?:参考)?答案\s*[:：]\s*([^\n]*)/);
    if (m2) { answer = m2[1].trim(); t = t.replace(m2[0], ''); }
  }

  var me = t.match(/(?:[【\[]\s*(?:解析|详解|分析|点评)\s*[】\]])|(?:(?:^|\n)\s*(?:解析|详解|分析|点评)\s*[:：])/);
  if (me && me.index != null) {
    var tail = t.slice(me.index + me[0].length).trim();
    if (tail.length <= 1200) { explain = tail; t = t.slice(0, me.index); }
  }
  return { text: t, answer: answer, explain: explain };
}

/* ---------- 选项 ---------- */

function qdExtractOptions(text) {
  var markers = [];
  var re = /([A-H])\s*[.、．)）]/g;
  var m;
  while ((m = re.exec(text)) !== null) {
    var idx = m.index;
    var before = idx > 0 ? text.charAt(idx - 1) : '';
    if (before && /[A-Za-z0-9]/.test(before)) continue;
    markers.push({ key: m[1], start: idx, cstart: re.lastIndex });
  }

  var best = null;
  for (var i = 0; i < markers.length; i++) {
    if (markers[i].key !== 'A') continue;
    var pre = markers[i].start > 0 ? text.charAt(markers[i].start - 1) : '';
    if (pre && !/[\s)）】\]：:；;。，,]/.test(pre)) continue;
    var run = [markers[i]];
    var next = 'B';
    for (var j = i + 1; j < markers.length; j++) {
      if (markers[j].key === next) { run.push(markers[j]); next = String.fromCharCode(next.charCodeAt(0) + 1); }
    }
    if (run.length >= 2 && (!best || run.length > best.length)) best = run;
  }
  if (!best) return null;

  var stem = text.slice(0, best[0].start);
  if (!stem.replace(/\s/g, '')) return null;

  var options = [];
  for (var k = 0; k < best.length; k++) {
    var end = k + 1 < best.length ? best[k + 1].start : text.length;
    var body = text.slice(best[k].cstart, end).replace(/\s+/g, ' ');
    body = body.replace(/^[、.．:：\s]+/, '').replace(/[;；,，]$/, '').trim();
    if (!body) continue;
    options.push({ key: best[k].key, text: body });
  }
  if (options.length < 2) return null;
  return { stem: stem, options: options };
}

/* ---------- 类型 / 答案规范化 ---------- */

var QD_JUDGE_WORDS = /^(正确|错误|对|错|√|×|是|否|true|false|t|f|yes|no)$/;

function qdNormJudge(s) {
  var t = String(s == null ? '' : s).replace(/[\s。.、,，]/g, '').toLowerCase();
  if (/^(正确|对|√|对的|是|t|true|yes|y|v)$/.test(t)) return '正确';
  if (/^(错误|错|×|x|否|f|false|no|n|不正确)$/.test(t)) return '错误';
  return '';
}

function qdDetectType(q) {
  var opts = q.options || [];
  var stem = String(q.stem || '');
  if (opts.length === 2) {
    var all = opts.every(function (o) { return QD_JUDGE_WORDS.test(String(o.text).replace(/[\s。.]/g, '').toLowerCase()); });
    if (all) return 'judge';
  }
  if (opts.length >= 2) return 'choice';
  if (/判断|是否正确|对不对|说法正误|正误/.test(stem)) return 'judge';
  var hasBlankParen = /\(\s{0,6}\)/; // toHalf 之后括号是半角
  var hasBlank = /(_{2,}|＿{2,})/.test(stem);
  if (hasBlankParen.test(stem) && /[)）]\s*[。.?？]?\s*$/.test(stem) && !hasBlank) return 'judge';
  if (hasBlank) return 'fill';
  if (/填空|补全|填入|填入下列/.test(stem)) return 'fill';
  if (hasBlankParen.test(stem)) return 'fill';
  return 'short';
}

/* 把一行答案文本落到题目上：判断题的字母答案按选项文字映射成「正确 / 错误」 */
function qdApplyAnswer(q, raw) {
  var s = toHalf(raw == null ? '' : String(raw)).trim();
  if (!s) return '';
  if (q.type === 'judge') {
    var j = qdNormJudge(s);
    if (j) return j;
    var lm = s.match(/[A-Ha-h]/);
    if (lm) {
      var texts = q._judgeTexts || [];
      var i = 'ABCDEFGH'.indexOf(lm[0].toUpperCase());
      if (texts[i]) return texts[i];
      return lm[0].toUpperCase() === 'A' ? '正确' : '错误';
    }
    return s;
  }
  return qdNormalizeAnswer(q, s);
}

function qdCountBlanks(stem) {
  var m = String(stem).match(/(_{2,}|＿{2,}|\(\s{2,}\)|[（(]\s{2,}[)）])/g);
  return m ? m.length : 0;
}

function qdSplitAnswerParts(a) {
  var s = String(a == null ? '' : a).trim();
  if (!s) return [];
  return s.split(/[;；|｜]/).map(function (x) { return x.trim(); }).filter(Boolean);
}

function qdNormalizeAnswer(q, a) {
  /* 兼容旧写法 qdNormalizeAnswer(value, type) */
  if (typeof q === 'string' || q == null) {
    var val = toHalf(q == null ? '' : q).trim();
    if (!val) return '';
    if (a === 'choice') {
      var ls = val.toUpperCase().match(/[A-H]/g) || [];
      return ls.filter(function (x, i) { return ls.indexOf(x) === i; }).sort().join('');
    }
    if (a === 'judge') return qdNormJudge(val) || val;
    return val.replace(/\s+/g, ' ');
  }
  var s = toHalf(a == null ? '' : String(a)).trim();
  if (!s) return '';
  if (q.type === 'choice') {
    var letters = s.toUpperCase().match(/[A-H]/g);
    if (!letters) return s;
    var keys = (q.options || []).map(function (o) { return o.key; });
    var set = [];
    letters.forEach(function (x) { if (set.indexOf(x) < 0) set.push(x); });
    if (keys.length) {
      var filtered = set.filter(function (x) { return keys.indexOf(x) >= 0; });
      if (filtered.length) set = filtered;
    }
    return set.sort().join('');
  }
  if (q.type === 'judge') {
    var j = qdNormJudge(s);
    if (j) return j;
    var lm = s.match(/[A-Ha-h]/);
    if (lm) return lm[0].toUpperCase() === 'A' ? '正确' : '错误';
    return s;
  }
  return s.replace(/\s+/g, ' ').replace(/^[：:]\s*/, '').trim();
}

/* ---------- 知识点 ---------- */

var QD_TOPIC_RULES = [
  ['函数与导数', ['函数', '定义域', '值域', '奇偶', '单调', '反函数', 'f(x)', '导数', '切线', '极值', '零点', '图象']],
  ['方程与不等式', ['方程', '不等式', '解集', '判别式', '实根', '解得', '的解是']],
  ['数列', ['数列', '等差', '等比', '通项', '前n项', '求和', 'sn']],
  ['三角函数', ['三角', 'sin', 'cos', 'tan', '正弦', '余弦', '弧度', '解三角形']],
  ['立体几何', ['棱锥', '棱柱', '圆柱', '圆锥', '球', '空间中', '二面角', '表面积', '体积']],
  ['解析几何', ['椭圆', '双曲线', '抛物线', '斜率', '焦点', '离心率', '坐标系', '直线方程']],
  ['概率与统计', ['概率', '随机', '期望', '方差', '频率', '抽样', '统计', '分布']],
  ['集合与逻辑', ['集合', '交集', '并集', '补集', '充分', '必要', '命题', '充要']],
  ['力学', ['受力', '加速度', '速度', '动量', '牛顿', '摩擦', '重力', '弹簧', '运动', 'force', 'speed', 'velocity', 'acceleration', 'friction', 'gravity', 'newton', 'momentum', 'mass', 'vacuum', 'm/s', 'energy', 'work done']],
  ['声与波', ['声速', '声音', '声波', '声音的传播', 'sound', 'wave', 'frequency', '波长', '回声']],
  ['电磁学', ['电场', '磁场', '电流', '电阻', '电压', '电磁感应', '电容', '洛伦兹']],
  ['光学与热学', ['折射', '反射', '透镜', '温度', '热量', '理想气体', '压强']],
  ['化学基础', ['摩尔', '溶液', '离子', '氧化', '还原', '化学键', 'ph', '化学方程式']],
  ['有机化学', ['有机', '烃', '醇', '醛', '酯', '苯环', '同分异构']],
  ['生物', ['细胞', '遗传', '基因', '生态', '光合', '呼吸作用', '酶', 'dna', '蛋白质']],
  ['英语语法', ['时态', '从句', '被动语态', '虚拟语气', '非谓语', '语法', 'tense', 'grammar', 'choose the best']],
  ['英语阅读', ['passage', 'according to', 'author', 'paragraph', '阅读下面', '阅读短文']],
  ['词汇与拼写', ['词汇', '单词', '拼写', '词义', 'word', 'phrase']],
  ['文言文', ['文言', '实词', '虚词', '翻译', '加点词']],
  ['古诗文默写', ['默写', '补写', '名句', '古诗']],
  ['现代文阅读', ['赏析', '概括', '主旨', '表达效果', '修辞', '画线句']],
  ['写作', ['作文', '写作', '不少于', '字左右']]
];

function qdTopicFromSection(t) {
  var s = String(t || '').replace(/^[一二三四五六七八九十百零\d]{1,4}\s*[、.．]\s*/, '').trim();
  if (!s) return '';
  if (/^(单项?选择|多项?选择|选择|填空|判断|解答|计算|简答|应用|实验|作图|阅读|完形|写作|作文|翻译|单词|语法|综合)/.test(s)) {
    if (/题/.test(s)) return '';
  }
  return s.slice(0, 28);
}

function qdGuessTopic(q) {
  var sec = qdTopicFromSection(q.section);
  if (sec) return sec;
  var hay = (q.stem + ' ' + (q.options || []).map(function (o) { return o.text; }).join(' ')).toLowerCase();
  for (var i = 0; i < QD_TOPIC_RULES.length; i++) {
    var rule = QD_TOPIC_RULES[i];
    for (var k = 0; k < rule[1].length; k++) {
      if (hay.indexOf(rule[1][k]) >= 0) return rule[0];
    }
  }
  if (/[a-z]{4,}/.test(hay) && !/[\u4e00-\u9fff]/.test(q.stem)) {
    return /choose the best|tense|gr?ammar|verb|sentence|blank|passage|according to|paragraph|author|word|phrase/i.test(hay)
      ? '英语' : '未分类';
  }
  return '未分类';
}

/* ---------- 主流程 ---------- */

function qdCleanStem(s) {
  var t = String(s || '');
  t = t.replace(/[（(]\s*\d{1,3}\s*分\s*[)）]/g, '');
  t = t.replace(/[（(][^）)]{0,12}共\s*\d+\s*分[^）)]*[)）]/g, '');
  t = t.replace(/[ \t]{2,}/g, ' ');
  t = t.replace(/\n[ \t]+/g, '\n').replace(/[ \t]+\n/g, '\n');
  t = t.replace(/\n{2,}/g, '\n');
  return t.trim().slice(0, QD_MAX_STEM);
}

function qdBuildQuestion(block) {
  var raw = block.lines.join('\n');
  var info = qdExtractInline(raw);
  var text = qdJoinLines(info.text.split('\n'));

  var opt = qdExtractOptions(text);
  var stem = opt ? opt.stem : text;
  var options = opt ? opt.options : [];

  stem = qdCleanStem(stem);
  if (!stem) return null;

  var q = {
    no: block.no,
    section: block.section || '',
    stem: stem,
    options: options,
    answer: info.answer || '',
    explain: info.explain || '',
    topic: '',
    type: 'short',
    blanks: 1,
    answerSrc: info.answer ? 'inline' : ''
  };

  q.type = qdDetectType(q);

  if (q.type === 'judge') {
    q._judgeTexts = options.map(function (o) { return qdNormJudge(o.text) || String(o.text).trim(); });
    q.answer = qdApplyAnswer(q, info.answer);
    q.options = [];
  }

  if (q.type === 'fill') {
    q.blanks = Math.max(1, qdCountBlanks(stem), qdSplitAnswerParts(q.answer).length);
  }

  if (q.type === 'choice' || q.type === 'judge') {
    q.stem = q.stem.replace(/[（(]\s*[)）]\s*$/, '').trim();
  }

  q.answer = qdNormalizeAnswer(q, q.answer);
  q.topic = qdGuessTopic(q);
  return q;
}

function parseQuestions(raw) {
  var text = toHalf(raw).replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  var parts = qdSplitAnswerKey(text);
  var lines = qdCleanLines(parts.body.split('\n'));
  var keyMap = qdParseAnswerKey(parts.key);
  var blocks = qdSplitBlocks(lines);

  var questions = [];
  for (var i = 0; i < blocks.length; i++) {
    var q = qdBuildQuestion(blocks[i]);
    if (q && q.stem.length >= 4) questions.push(q);
  }

  var keyNos = Object.keys(keyMap);
  var direct = 0;
  if (keyNos.length) {
    questions.forEach(function (q) {
      if (!q.answer && keyMap[q.no] != null) {
        q.answer = qdApplyAnswer(q, keyMap[q.no]);
        q.answerSrc = 'key';
        direct++;
      }
    });
    if (direct === 0) {
      var filled = 0;
      questions.forEach(function (q, idx) {
        if (!q.answer && keyMap[idx + 1] != null) {
          q.answer = qdApplyAnswer(q, keyMap[idx + 1]);
          q.answerSrc = 'key';
          filled++;
        }
      });
      direct = filled;
    }
  }

  questions.forEach(function (q, idx) { q.seq = idx + 1; q.id = 'q' + (idx + 1); delete q._judgeTexts; });

  return {
    questions: questions,
    meta: {
      keyCount: keyNos.length,
      keyAssigned: direct,
      rawLength: String(raw || '').length,
      sections: questions.map(function (q) { return q.section; }).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; })
    }
  };
}

/* ---------- 题库统计 ---------- */

function qdStats(bank) {
  var qs = (bank && bank.questions) || [];
  var s = { total: qs.length, choice: 0, judge: 0, fill: 0, short: 0, answered: 0, missing: 0 };
  qs.forEach(function (q) {
    if (q.type === 'choice') s.choice++;
    else if (q.type === 'judge') s.judge++;
    else if (q.type === 'fill') s.fill++;
    else s.short++;
    if (q.answer) s.answered++; else s.missing++;
  });
  s.gradable = s.answered;
  return s;
}

function qdTitleFrom(name, text) {
  var base = String(name || '').replace(/\.[^.]+$/, '').trim();
  if (base && base.length <= 40) return base;
  var first = String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean)[0] || '未命名题库';
  return first.slice(0, 40);
}
