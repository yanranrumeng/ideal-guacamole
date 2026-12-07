/* =============================================================================
   08 结果：自动批改、统计、错题分析、逐题回顾、自评、报告导出
   ========================================================================== */

var QD_TOPIC_HINTS = [
  { k: '方程', v: '先复习一元二次方程的三种解法（因式分解、配方、求根公式），再专门练「根与系数关系」与含参方程。' },
  { k: '函数', v: '把函数的定义域、值域、单调性和图像特征整理成一页笔记，做题时先画草图再判断。' },
  { k: '三角', v: '背熟特殊角的三角函数值、同角关系与和差公式，做题先判断用哪个公式。' },
  { k: '数列', v: '熟记等差、等比数列的通项与求和公式，注意项数 n 的取值不要算错。' },
  { k: '概率', v: '理清「总情况数」和「符合条件的情况数」，古典概型建议列出样本空间逐个检查。' },
  { k: '统计', v: '区分平均数、中位数、众数与方差的意义，注意题目问的是哪个统计量。' },
  { k: '几何', v: '几何题先把已知条件标在图上，注意定理的适用前提（如「两直线平行」才能用同位角相等）。' },
  { k: '力学', v: '先画受力分析图，再列方程；注意单位统一与矢量方向。' },
  { k: '电学', v: '先画电路图并标出已知量，串联分压、并联分流要分清。' },
  { k: '英语语法', v: '注意时态与主谓一致：先找主语单复数，再判断时间标志词，最后选动词形式。' },
  { k: '词汇', v: '把错题中的生词抄进单词本，结合例句记忆，第二天再回顾一次。' },
  { k: '阅读理解', v: '先看题干再读文章，定位关键句；错误选项常出现「偷换概念」「以偏概全」。' },
  { k: '化学', v: '熟记常见物质的化学式与反应现象，方程式注意配平与条件。' },
  { k: '生物', v: '把概念图自己画一遍，注意过程性知识的先后顺序。' },
  { k: '历史', v: '按时间轴整理事件，注意区分直接原因、根本原因与影响。' },
  { k: '地理', v: '结合地图定位，注意自然因素与人文因素的分层分析。' },
  { k: '政治', v: '先判断题目考查的模块（经济、政治、文化、哲学），再调用对应原理作答。' }
];

function topicHintOf(topic) {
  for (var i = 0; i < QD_TOPIC_HINTS.length; i++) {
    if (topic.indexOf(QD_TOPIC_HINTS[i].k) >= 0) return QD_TOPIC_HINTS[i].v;
  }
  return '';
}

function topicStatsOf(items) {
  var map = {};
  items.forEach(function (it) {
    if (it.status === 'manual' || it.status === 'noanswer') return;
    var name = it.topic || '未分类';
    if (!map[name]) map[name] = { name: name, total: 0, wrong: 0, correct: 0, manual: 0 };
    map[name].total++;
    if (it.status === 'correct') map[name].correct++;
    else map[name].wrong++;
  });
  var arr = Object.keys(map).map(function (k) { return map[k]; });
  arr.forEach(function (t) { t.rate = t.total ? t.correct / t.total : 0; });
  arr.sort(function (a, b) { return (b.wrong - a.wrong) || (a.rate - b.rate) || (b.total - a.total); });
  return arr;
}

function recomputeStats(rec) {
  var items = rec.items;
  var total = items.length;
  var correct = 0, wrong = 0, partial = 0, blank = 0, manual = 0;
  items.forEach(function (it) {
    if (it.status === 'correct') correct++;
    else if (it.status === 'wrong') wrong++;
    else if (it.status === 'partial') partial++;
    else if (it.status === 'blank') blank++;
    else manual++;
  });
  var autoTotal = correct + wrong + partial + blank;
  var score = correct + partial * 0.5;
  var accuracy = autoTotal ? score / autoTotal : 0;
  var times = items.map(function (it) { return it.qTime || 0; }).filter(function (t) { return t > 0; });
  var avgMs = times.length ? times.reduce(function (a, b) { return a + b; }, 0) / times.length : 0;
  var slowest = items.slice().sort(function (a, b) { return (b.qTime || 0) - (a.qTime || 0); }).slice(0, 3);

  rec.stats = {
    total: total,
    correct: correct,
    wrong: wrong,
    partial: partial,
    blank: blank,
    manual: manual,
    autoTotal: autoTotal,
    score: score,
    accuracy: accuracy,
    errorRate: autoTotal ? 1 - score / autoTotal : 0,
    durationMs: rec.durationMs,
    avgMs: avgMs,
    slowest: slowest
  };
  rec.wrongCount = wrong + partial + blank;
  rec.topics = topicStatsOf(items);
  rec.advice = buildAdvice(rec);
  return rec;
}

function buildAdvice(rec) {
  var s = rec.stats;
  var lines = [];
  var weak = rec.topics.filter(function (t) { return t.wrong > 0; });

  if (!s.autoTotal) {
    lines.push('这次全是主观题或未填答案的题，没有可自动判定的部分。请在下方逐题自评，系统会重新计算正确率。');
  } else if (s.accuracy >= 0.9) {
    lines.push('整体正确率 ' + fmtPct(s.accuracy) + '，掌握得很稳。可以适当提高速度，或者用「只练错题」把细节漏洞补上。');
  } else if (s.accuracy >= 0.75) {
    lines.push('整体正确率 ' + fmtPct(s.accuracy) + '，基础不错。重点看下面错得最多的知识点，把同类题再练 3–5 道。');
  } else if (s.accuracy >= 0.5) {
    lines.push('整体正确率 ' + fmtPct(s.accuracy) + '，说明部分知识点还没吃透。建议先按知识点分块复习，再回来做整套练习。');
  } else {
    lines.push('整体正确率 ' + fmtPct(s.accuracy) + '，这次失分较多，不要慌。先把错题按知识点归类，一次只攻一个方向，每天 15–20 分钟即可。');
  }

  weak.slice(0, 3).forEach(function (t) {
    var hint = topicHintOf(t.name);
    lines.push('「' + t.name + '」错了 ' + t.wrong + ' / ' + t.total + ' 题（正确率 ' + fmtPct(t.rate) + '）。' + (hint || '建议回到对应章节复习概念与例题，再把这一知识点的错题重做一遍。'));
  });

  if (weak.length > 3) {
    lines.push('另外「' + weak.slice(3, 6).map(function (t) { return t.name; }).join('」「') + '」也有错题，可以先从错得最多的两个方向开始。');
  }

  if (s.blank > 0) lines.push('有 ' + s.blank + ' 题空着没写。空题无法判断是"不会"还是"来不及"，下次不妨先写一个思路或关键步骤。');
  if (s.manual > 0) lines.push('有 ' + s.manual + ' 题需要你自己判分（主观题或题库缺少答案），请在下方逐题标记。');
  if (s.avgMs > 120000 && s.autoTotal >= 5) lines.push('平均每题用时 ' + fmtDuration(s.avgMs) + '，偏慢。先把同类题做熟，再逐步计时提速。');
  else if (s.avgMs > 0 && s.avgMs < 20000 && s.accuracy < 0.7 && s.autoTotal >= 5) lines.push('平均每题 ' + fmtDuration(s.avgMs) + '，速度很快但错误偏多，建议放慢一点、把题干读完再选。');

  if (s.slowest && s.slowest[0] && s.slowest[0].qTime > 60000) {
    lines.push('耗时最长的是第 ' + s.slowest.map(function (it) { return it.no; }).filter(Boolean).slice(0, 3).join('、') + ' 题，这些题值得单独复盘思路。');
  }
  return lines;
}

function gradeRun(run) {
  var rec = {
    id: uid('res'),
    at: Date.now(),
    mode: run.mode || 'normal',
    bankId: S.bank ? S.bank.id : '',
    bankTitle: run.bankTitle,
    durationMs: (run.finishedAt || Date.now()) - run.startedAt,
    total: run.items.length,
    items: run.items.map(function (it) {
      var q = qById(it.qid) || { stem: '', type: 'short', topic: '未分类' };
      var ans = run.answers[it.qid];
      var status = gradeAnswer(q, ans);
      return {
        qid: it.qid,
        no: q.no,
        type: q.type,
        topic: q.topic || '未分类',
        status: status,
        user: displayAnswer(q, ans),
        userRaw: ans,
        answer: q.answer || '',
        explain: q.explain || '',
        stem: q.stem || '',
        options: q.options || [],
        optOrder: it.optOrder || [],
        qTime: run.qTime[it.qid] || 0
      };
    })
  };
  return recomputeStats(rec);
}

function findResult(id) {
  if (S.last && S.last.id === id) return S.last;
  return S.history.filter(function (h) { return h.id === id; })[0] || null;
}

function openResult(rec) {
  if (!rec) return;
  if (!rec.stats) recomputeStats(rec);
  S.last = rec;
  go('result');
}

/* ---------- 视图 ---------- */

function renderResult() {
  var view = resetView();
  var rec = S.last;
  if (!rec) { go('setup'); return; }
  var s = rec.stats;
  var acc = s.accuracy;
  var tone = acc >= 0.8 ? 'good' : acc >= 0.5 ? 'mid' : 'bad';
  var title = acc >= 0.9 ? '非常稳' : acc >= 0.8 ? '掌握得不错' : acc >= 0.6 ? '还需要再练' : '这次有点吃力';
  var detailLink = rec.bankId && S.bank && S.bank.id === rec.bankId;

  var html = '';

  html += '<section class="card result-hero">' +
    '<div>' +
      '<div class="score-tag">' + QD_ICON.target + '本次练习 · ' + new Date(rec.at).toLocaleString('zh-CN', { hour12: false }) +
        (rec.mode === 'wrong' ? ' · 错题重练' : '') + '</div>' +
      '<h2>' + esc(title) + '</h2>' +
      '<p class="muted small mt8">正确率 <b>' + fmtPct(acc) + '</b> · 错误率 <b>' + fmtPct(s.errorRate) + '</b>' +
        (s.manual ? ' · ' + s.manual + ' 题待自评' : '') + '</p>' +
      '<div class="chips">' +
        '<span class="chip line">' + esc(rec.bankTitle) + '</span>' +
        '<span class="chip">用时 ' + fmtDuration(rec.durationMs) + '</span>' +
        (s.avgMs >= 1000 ? '<span class="chip">平均每题 ' + fmtDuration(s.avgMs) + '</span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="stats">' +
      '<div class="stat good"><b>' + s.correct + '</b><span>答对</span></div>' +
      '<div class="stat bad"><b>' + (s.wrong + s.partial) + '</b><span>答错</span></div>' +
      (s.manual
        ? '<div class="stat mid"><b>' + s.manual + '</b><span>待自评</span></div>'
        : '<div class="stat"><b>' + s.blank + '</b><span>未作答</span></div>') +
      '<div class="stat ' + tone + '"><b>' + fmtPct(acc) + '</b><span>正确率</span></div>' +
    '</div>' +
  '</section>';

  html += '<div class="row wrap gap8 mt16">' +
    '<button type="button" class="btn primary" data-act="retry-all">再来一轮</button>' +
    (rec.wrongCount ? '<button type="button" class="btn line" data-act="retry-wrong">只练这 ' + rec.wrongCount + ' 道错题</button>' : '') +
    '<button type="button" class="btn line" data-act="export-report">导出/打印报告</button>' +
    (detailLink ? '<button type="button" class="btn ghost" data-act="go-editor">对照题目校对</button>' : '') +
    '<button type="button" class="btn ghost" data-act="go-setup">返回设置</button>' +
  '</div>';

  if (rec.topics && rec.topics.length) {
    var maxWrong = Math.max.apply(null, rec.topics.map(function (t) { return t.wrong; })) || 1;
    html += '<section class="card pad mt16">' +
      '<div class="row space"><h3>错题方向</h3><span class="muted tiny">按错题数排序</span></div>' +
      '<div class="mt12">' +
        rec.topics.map(function (t) {
          var w = Math.round(t.wrong / maxWrong * 100);
          return '<div class="topic-row">' +
            '<div class="topic-name" title="' + esc(t.name) + '">' + esc(t.name) + '</div>' +
            '<div class="topic-bar"><i style="width:' + w + '%"></i></div>' +
            '<div class="topic-count">' + t.correct + '/' + t.total + '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
      (rec.topics[0] && rec.topics[0].wrong ? '<div class="alert warn mt12"><div><b>重点补：' + esc(rec.topics.filter(function (t) { return t.wrong; }).slice(0, 2).map(function (t) { return t.name; }).join('、')) + '</b>。下面有逐题回顾，先看错因再看解析。</div></div>' : '') +
    '</section>';
  }

  if (rec.advice && rec.advice.length) {
    html += '<section class="card pad mt16">' +
      '<h3>接下来怎么练</h3>' +
      '<ul class="advice mt12">' + rec.advice.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' +
    '</section>';
  }

  if (s.slowest && s.slowest.length && s.slowest[0].qTime > 0) {
    html += '<section class="card pad mt16">' +
      '<h3>用时最长的题</h3><div class="mt8">' +
      s.slowest.filter(function (it) { return it.qTime > 0; }).map(function (it) {
        return '<div class="time-item"><span>第 ' + (it.no || '?') + ' 题 · ' + esc(it.topic) + '</span><b>' + fmtDuration(it.qTime) + '</b></div>';
      }).join('') +
      '</div></section>';
  }

  html += '<section class="card pad mt16">' +
    '<div class="row space wrap"><h3>逐题回顾</h3>' +
      '<div class="row gap8 tiny muted"><span>✓ 对</span><span>✗ 错</span><span>○ 未答</span><span>◐ 部分</span><span>自评</span></div>' +
    '</div>' +
    '<div class="review mt12">' +
      rec.items.map(function (it, i) { return reviewItemHtml(it, i); }).join('') +
    '</div>' +
  '</section>';

  view.innerHTML = html;
  bindResult(view);
}

var STATUS_TEXT = { correct: '答对', wrong: '答错', blank: '未作答', partial: '部分正确', manual: '待自评', noanswer: '无标准答案' };

function reviewItemHtml(it, i) {
  var status = it.status;
  var cls = status === 'correct' ? 'correct' : status === 'partial' ? 'partial' : status === 'blank' ? 'blank' : (status === 'manual' || status === 'noanswer') ? 'manual' : 'wrong';
  var tag = status === 'manual' ? '待自评' : status === 'noanswer' ? '无标准答案' : STATUS_TEXT[status];

  var h = '<div class="review-item ' + cls + '">' +
    '<div class="review-head">' +
      '<span class="qno">' + (it.no || i + 1) + '</span>' +
      '<span class="badge ' + esc(it.type) + '">' + (QD_TYPE_LABEL[it.type] || '主观') + '</span>' +
      '<span class="chip">' + esc(it.topic) + '</span>' +
      '<span class="grow"></span>' +
      '<span class="badge ' + (status === 'correct' ? 'ok' : status === 'blank' ? '' : 'bad') + '">' + tag + '</span>' +
      (it.qTime ? '<span class="tiny muted">' + fmtDuration(it.qTime) + '</span>' : '') +
    '</div>' +
    '<div class="review-stem">' + esc(it.stem) + '</div>';

  if (it.type === 'choice' && it.options && it.options.length) {
    var order = (it.optOrder && it.optOrder.length) ? it.optOrder : it.options.map(function (o) { return o.key; });
    var pick = String(it.user || '').toUpperCase();
    var right = String(it.answer || '').toUpperCase();
    h += '<div class="review-opts">' + order.map(function (key) {
      var o = it.options.filter(function (x) { return x.key === key; })[0];
      if (!o) return '';
      var c = right.indexOf(key) >= 0 ? 'right' : (pick.indexOf(key) >= 0 ? 'wrong' : '');
      return '<div class="o ' + c + '">' + esc(key) + '. ' + esc(o.text) + '</div>';
    }).join('') + '</div>';
  }

  h += '<div class="review-answer">' +
    '<span class="kv">你的答案：<b>' + (it.user ? esc(it.user) : '（空）') + '</b></span>' +
    (it.answer ? '<span class="kv">正确答案：<b>' + esc(it.answer) + '</b></span>' : '') +
  '</div>';

  if (status === 'manual' || status === 'noanswer') {
    h += '<div class="self-grade">' +
      '<span class="tiny muted mr8">自己判一下：</span>' +
      '<button type="button" class="btn sm line" data-act="self" data-qid="' + esc(it.qid) + '" data-v="correct">判为正确</button>' +
      '<button type="button" class="btn sm line" data-act="self" data-qid="' + esc(it.qid) + '" data-v="wrong">判为错误</button>' +
    '</div>';
  }

  if (it.explain) h += '<div class="review-exp">解析：' + esc(it.explain) + '</div>';
  h += '</div>';
  return h;
}

function bindResult(view) {
  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    var rec = S.last;
    if (!rec) return;
    if (act === 'retry-all') { go('setup'); startPractice('normal'); }
    else if (act === 'retry-wrong') {
      S.last = findResult(rec.id) || rec;
      startPractice('wrong');
    }
    else if (act === 'go-setup') go('setup');
    else if (act === 'go-editor') go('editor');
    else if (act === 'export-report') exportReport(rec);
    else if (act === 'self') {
      var qid = t.getAttribute('data-qid');
      var v = t.getAttribute('data-v');
      var item = rec.items.filter(function (x) { return x.qid === qid; })[0];
      if (!item) return;
      item.status = v;
      recomputeStats(rec);
      var idx = S.history.map(function (h) { return h.id; }).indexOf(rec.id);
      if (idx >= 0) S.history[idx] = rec; else pushHistory(rec);
      saveHistory();
      renderResult();
      toast('已记录自评结果', 'ok');
    }
  });
}

/* ---------- 报告导出 ---------- */

function buildReportHtml(rec) {
  var s = rec.stats;
  var rows = rec.items.map(function (it, i) {
    return '<tr class="' + it.status + '">' +
      '<td>' + (it.no || i + 1) + '</td>' +
      '<td>' + (QD_TYPE_LABEL[it.type] || '') + '</td>' +
      '<td>' + esc(it.topic) + '</td>' +
      '<td>' + esc(it.stem.slice(0, 120)) + (it.stem.length > 120 ? '…' : '') + '</td>' +
      '<td>' + esc(it.user || '（空）') + '</td>' +
      '<td>' + esc(it.answer || '—') + '</td>' +
      '<td>' + (STATUS_TEXT[it.status] || it.status) + '</td>' +
      '</tr>';
  }).join('');

  var html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>练习报告 · ' + esc(rec.bankTitle) + '</title>' +
    '<style>body{font-family:-apple-system,"Microsoft YaHei",sans-serif;color:#151c2c;margin:32px;line-height:1.7}' +
    'h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:22px 0 8px}' +
    '.meta{color:#6d7789;font-size:13px}.stats{display:flex;gap:14px;margin:14px 0;flex-wrap:wrap}' +
    '.s{border:1px solid #e4e9f3;border-radius:10px;padding:8px 16px;text-align:center}' +
    '.s b{display:block;font-size:20px}.s span{font-size:12px;color:#6d7789}' +
    'table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}' +
    'th,td{border:1px solid #e4e9f3;padding:6px 8px;text-align:left;vertical-align:top}' +
    'th{background:#f6f8fd}tr.correct td:nth-child(7){color:#0f9d68}tr.wrong td:nth-child(7){color:#d33a42}tr.blank td:nth-child(7){color:#6d7789}' +
    'ul{padding-left:1.2em}li{margin:4px 0}@media print{body{margin:0}}</style></head><body>' +
    '<h1>练习报告 · ' + esc(rec.bankTitle) + '</h1>' +
    '<div class="meta">' + new Date(rec.at).toLocaleString('zh-CN', { hour12: false }) + ' · 用时 ' + fmtDuration(rec.durationMs) + '</div>' +
    '<div class="stats">' +
      '<div class="s"><b>' + s.correct + '/' + s.total + '</b><span>答对</span></div>' +
      '<div class="s"><b>' + fmtPct(s.accuracy) + '</b><span>正确率</span></div>' +
      '<div class="s"><b>' + fmtPct(s.errorRate) + '</b><span>错误率</span></div>' +
      '<div class="s"><b>' + (s.blank + s.wrong + s.partial) + '</b><span>错/未答</span></div>' +
      '<div class="s"><b>' + fmtDuration(s.avgMs) + '</b><span>平均每题</span></div>' +
    '</div>' +
    '<h2>错题方向</h2><ul>' +
      (rec.topics || []).filter(function (t) { return t.total; }).map(function (t) {
        return '<li>' + esc(t.name) + '：对 ' + t.correct + ' / ' + t.total + '（正确率 ' + fmtPct(t.rate) + '）</li>';
      }).join('') + '</ul>' +
    '<h2>建议</h2><ul>' + (rec.advice || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' +
    '<h2>逐题明细</h2>' +
    '<table><thead><tr><th>题号</th><th>题型</th><th>知识点</th><th>题干</th><th>我的答案</th><th>正确答案</th><th>结果</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<p class="meta" style="margin-top:20px">由「刷题机」生成 · 纯本地运行，数据没有上传</p>' +
    '</body></html>';

  return html;
}

function exportReport(rec) {
  var html = buildReportHtml(rec);
  downloadFile(safeFileName('练习报告_' + new Date(rec.at).toISOString().slice(0, 10) + '.html'), html, 'text/html;charset=utf-8');
  toast('报告已导出，可直接打印或发送', 'ok');
}
