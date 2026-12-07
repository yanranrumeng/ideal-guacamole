/* =============================================================================
   07 练习：单题作答、计时、答题卡、即时反馈
   ========================================================================== */

var QD_TIMER = null;

function qById(id) {
  if (!S.bank || !id) return null;
  return S.bank.questions.filter(function (q) { return q.id === id; })[0] || null;
}

function stopTimer() {
  if (QD_TIMER) { clearInterval(QD_TIMER); QD_TIMER = null; }
}

function startTimer() {
  stopTimer();
  QD_TIMER = setInterval(function () {
    if (!S.run || S.run.submitted) return;
    var el = document.getElementById('timer');
    if (el) el.textContent = fmtClock(Date.now() - S.run.startedAt);
  }, 1000);
  var el = document.getElementById('timer');
  if (el) el.textContent = fmtClock(Date.now() - S.run.startedAt);
}

function accountTime() {
  if (!S.run || S.run.submitted) return;
  var now = Date.now();
  var item = S.run.items[S.run.idx];
  if (item) S.run.qTime[item.qid] = (S.run.qTime[item.qid] || 0) + Math.max(0, now - (S.run.lastTick || now));
  S.run.lastTick = now;
}

/* ---------- 构建 / 开始 ---------- */

function startPractice(mode) {
  if (!S.bank) { go('import'); return; }
  var bank = S.bank;
  bank.questions.forEach(function (q, i) { if (!q.id) q.id = 'q' + (i + 1); });
  var pool = bank.questions.slice();
  if (mode === 'wrong') {
    if (!S.last) { toast('还没有上次成绩', 'bad'); return; }
    var ids = S.last.items.filter(function (it) {
      return it.status === 'wrong' || it.status === 'partial' || it.status === 'blank';
    }).map(function (it) { return it.qid; });
    pool = bank.questions.filter(function (q) { return ids.indexOf(q.id) >= 0; });
    if (!pool.length) { toast('上次没有错题', 'ok'); return; }
  }
  if (S.cfg.order === 'shuffle' || mode === 'wrong') pool = shuffle(pool);
  else pool = pool.slice().sort(function (a, b) { return (a.no || 0) - (b.no || 0); });

  var count = S.cfg.count === 'all' ? pool.length : Math.min(parseInt(S.cfg.count, 10) || pool.length, pool.length);
  pool = pool.slice(0, count);
  if (!pool.length) { toast('没有可以练习的题目', 'bad'); return; }

  var items = pool.map(function (q) {
    var keys = q.options.map(function (o) { return o.key; });
    if (S.cfg.shuffleOptions && keys.length > 1) keys = shuffle(keys);
    return { qid: q.id, optOrder: keys };
  });

  S.run = {
    id: uid('run'),
    bankId: bank.id,
    bankTitle: bank.title,
    mode: mode || 'normal',
    items: items,
    answers: {},
    checked: {},
    marked: {},
    idx: 0,
    startedAt: Date.now(),
    lastTick: Date.now(),
    qTime: {},
    submitted: false,
    instant: !!S.cfg.instant
  };
  S.bankSource = bank.questions;
  startTimer();
  go('practice');
}

function resumePractice(session) {
  S.run = session.run;
  S.run.lastTick = Date.now();
  startTimer();
  go('practice');
}

function tryResume(auto) {
  var sess = loadSession();
  if (!sess) { toast('没有未完成的练习', 'bad'); return; }
  if (!S.bank || S.bank.id !== sess.bankId) {
    if (!auto) { toast('题库已更换，无法恢复', 'bad'); return; }
    var b = loadBank();
    if (!b || b.id !== sess.bankId) { clearSession(); renderImport(); return; }
    S.bank = b;
  }
  resumePractice(sess);
}

/* ---------- 批改单个答案 ---------- */

function normText(s) {
  return toHalf(String(s == null ? '' : s))
    .replace(/[\s,，。．.！!？?；;：:"'“”‘’、（）()【】\[\]]/g, '')
    .toLowerCase();
}

/* 1/2、0.5、50% 视作同一个答案 */
function numOf(s) {
  var t = toHalf(String(s == null ? '' : s)).replace(/[\s,]/g, '').replace(/[−–—]/g, '-');
  if (!t) return NaN;
  var m = t.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    var d = parseFloat(m[2]);
    return d ? parseFloat(m[1]) / d : NaN;
  }
  var p = t.match(/^(-?\d+(?:\.\d+)?)%$/);
  if (p) return parseFloat(p[1]) / 100;
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  return NaN;
}

function sameAnswer(a, b) {
  if (normText(a) && normText(a) === normText(b)) return true;
  var x = numOf(a), y = numOf(b);
  return isFinite(x) && isFinite(y) && Math.abs(x - y) < 1e-9;
}

function blankOf(ans) {
  if (ans == null) return true;
  if (Array.isArray(ans)) return !ans.some(function (v) { return String(v || '').trim(); });
  return !String(ans).trim();
}

function gradeAnswer(q, ans) {
  if (!q) return 'noanswer';
  if (q.type === 'short') return 'manual';
  if (blankOf(ans)) return 'blank';
  if (!q.answer || !String(q.answer).trim()) return 'noanswer';

  if (q.type === 'choice') {
    var u = String(ans).toUpperCase().replace(/[^A-H]/g, '').split('').sort().join('');
    var a = String(q.answer).toUpperCase().replace(/[^A-H]/g, '').split('').sort().join('');
    return u && u === a ? 'correct' : 'wrong';
  }
  if (q.type === 'judge') {
    return qdNormalizeAnswer(ans, 'judge') === qdNormalizeAnswer(q.answer, 'judge') ? 'correct' : 'wrong';
  }
  if (q.type === 'fill') {
    var alts = String(q.answer).split(/\s*[/／]\s*/).filter(function (x) { return x; });
    var ua = Array.isArray(ans) ? ans : [ans];
    var filled = ua.filter(function (v) { return String(v || '').trim(); });
    if (alts.length <= 1) {
      var user = filled[0];
      if (!String(user == null ? '' : user).trim()) return 'blank';
      return sameAnswer(user, q.answer) || alts.some(function (x) { return sameAnswer(user, x); }) ? 'correct' : 'wrong';
    }
    var hit = 0, total = Math.max(alts.length, filled.length);
    alts.forEach(function (alt, i) {
      var cand = (alt || '').split(/\s*[|｜]\s*/);
      var u = filled[i] || '';
      if (String(u).trim() && cand.some(function (c) { return sameAnswer(u, c); })) hit++;
    });
    if (!hit) return 'wrong';
    return hit === total ? 'correct' : 'partial';
  }
  return 'wrong';
}

/* ---------- 答案读写 ---------- */

function getAns(qid) { return S.run ? S.run.answers[qid] : undefined; }

function setAns(qid, value) {
  if (!S.run) return;
  S.run.answers[qid] = value;
  saveSessionSoon();
  if (S.run.instant) renderPractice(true);
}

function displayAnswer(q, ans) {
  if (ans == null) return '';
  if (Array.isArray(ans)) return ans.map(function (v, i) { return String(v || '（空）'); }).join(' / ');
  return String(ans);
}

/* ---------- 渲染 ---------- */

function renderPractice(keepScroll) {
  var view = resetView();
  if (!S.run) { go('setup'); return; }
  var run = S.run;
  var item = run.items[run.idx];
  var q = qById(item.qid);
  if (!q) { go('setup'); return; }
  var ans = run.answers[q.id];
  var answered = !blankOf(ans);
  var showFb = run.instant && (run.checked[q.id] || (q.type === 'choice' || q.type === 'judge') && answered);
  var pct = Math.round((run.idx + 1) / run.items.length * 100);

  var html = '<section class="card practice">' +
    '<div class="practice-head">' +
      '<div class="row space wrap gap8">' +
        '<div class="row gap8 wrap">' +
          '<span class="pill">第 <b>' + (run.idx + 1) + '</b> / ' + run.items.length + ' 题</span>' +
          '<span class="pill">' + QD_ICON.clock + '<span id="timer">' + fmtClock(Date.now() - run.startedAt) + '</span></span>' +
          '<span class="pill">' + esc(run.mode === 'wrong' ? '错题重练' : run.bankTitle) + '</span>' +
          (run.instant ? '<span class="chip">即时反馈</span>' : '') +
        '</div>' +
        '<div class="row gap8">' +
          '<button type="button" class="btn line sm" data-act="mark">' + (run.marked[q.id] ? '取消标记' : '标记') + '</button>' +
          '<button type="button" class="btn ghost sm" data-act="quit">退出</button>' +
        '</div>' +
      '</div>' +
      '<div class="progressbar"><i style="width:' + pct + '%"></i></div>' +
    '</div>' +
    '<div class="p-question">' +
      '<div class="p-qhead">' +
        '<span class="qno">' + (q.no || run.idx + 1) + '</span>' +
        '<span class="badge ' + esc(q.type) + '">' + (QD_TYPE_LABEL[q.type] || '主观') + '</span>' +
        '<span class="chip">' + esc(q.topic || '未分类') + '</span>' +
        (run.marked[q.id] ? '<span class="chip warn">已标记</span>' : '') +
      '</div>' +
      '<div class="p-stem">' + esc(q.stem) + '</div>' +
      answerAreaHtml(q, item, ans, showFb) +
      (showFb ? feedbackHtml(q, ans) : '') +
    '</div>' +
    '<div class="practice-foot">' +
      '<div class="p-nav" role="navigation" aria-label="答题卡">' +
        run.items.map(function (it, i) {
          var a = run.answers[it.qid];
          var done = !blankOf(a);
          return '<button type="button" data-act="jump" data-i="' + i + '" class="' +
            (i === run.idx ? 'cur ' : '') + (done ? 'done ' : '') + (run.marked[it.qid] ? 'marked' : '') + '" title="第' + (i + 1) + '题">' + (i + 1) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="row gap8">' +
        '<button type="button" class="btn line" data-act="prev"' + (run.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
        (run.idx === run.items.length - 1
          ? '<button type="button" class="btn primary" data-act="submit">交卷批改</button>'
          : '<button type="button" class="btn primary" data-act="next">下一题</button>') +
      '</div>' +
    '</div>' +
  '</section>';

  view.innerHTML = html;
  bindPractice(view);
}

function answerAreaHtml(q, item, ans, showFb) {
  var h = '';
  if (q.type === 'choice') {
    h += '<div class="p-options">';
    item.optOrder.forEach(function (key) {
      var opt = q.options.filter(function (o) { return o.key === key; })[0];
      if (!opt) return;
      var picked = String(ans || '').toUpperCase().indexOf(key) >= 0;
      var correctKey = showFb && q.answer && String(q.answer).toUpperCase().indexOf(key) >= 0;
      var cls = picked ? 'selected' : '';
      if (showFb) {
        if (correctKey) cls = 'right';
        else if (picked) cls = 'wrongpick';
      }
      h += '<button type="button" class="p-opt ' + cls + '" data-act="pick" data-key="' + esc(key) + '">' +
        '<span class="key">' + esc(key) + '</span><span class="txt">' + esc(opt.text) + '</span></button>';
    });
    h += '</div>';
  } else if (q.type === 'judge') {
    h += '<div class="p-options">';
    ['正确', '错误'].forEach(function (v) {
      var picked = qdNormalizeAnswer(ans, 'judge') === v;
      var cls = picked ? 'selected' : '';
      if (showFb) {
        var ok = qdNormalizeAnswer(q.answer, 'judge') === v;
        if (ok) cls = 'right';
        else if (picked) cls = 'wrongpick';
      }
      h += '<button type="button" class="p-opt ' + cls + '" data-act="pick-judge" data-v="' + v + '">' +
        '<span class="key">' + (v === '正确' ? '√' : '×') + '</span><span class="txt">' + v + '</span></button>';
    });
    h += '</div>';
  } else if (q.type === 'fill') {
    var arr = Array.isArray(ans) ? ans : (ans ? [ans] : []);
    var blanks = Math.max(1, q.blanks || 1);
    h += '<div class="p-fill">';
    for (var i = 0; i < blanks; i++) {
      h += '<div class="line">' + (blanks > 1 ? '<span>空 ' + (i + 1) + '</span>' : '<span>答案</span>') +
        '<input class="input" data-fill="' + i + '" value="' + esc(arr[i] || '') + '" placeholder="在这里填写" autocomplete="off"></div>';
    }
    h += '</div>';
  } else {
    h += '<div class="p-short"><textarea class="textarea" data-short="1" rows="6" placeholder="写下你的解答或要点（交卷后自己判分）" style="font-size:14.5px">' + esc(typeof ans === 'string' ? ans : '') + '</textarea></div>';
  }
  if (showFb && q.type === 'short') {
    h += '<div class="alert info mt12"><div><b>参考答案：</b>' + esc(q.answer || '（题库未填答案）') + '</div></div>';
  }
  if (S.run.instant && !showFb && (q.type === 'fill' || q.type === 'short')) {
    h += '<button type="button" class="btn line sm mt12" data-act="check">检查一下</button>';
  }
  return h;
}

function feedbackHtml(q, ans) {
  var status = gradeAnswer(q, ans);
  if (status === 'manual') return '';
  if (status === 'noanswer') {
    return '<div class="p-feedback bad">这道题题库里没有标准答案，交卷后需要你自己判定。</div>';
  }
  if (status === 'blank') return '';
  var ok = status === 'correct';
  var html = '<div class="p-feedback ' + (ok ? 'ok' : 'bad') + '">' +
    (ok ? '✓ 答对了。' : (status === 'partial' ? '部分正确。' : '✗ 答错了。')) +
    ' 正确答案：<b>' + esc(q.answer) + '</b>';
  if (q.explain) html += '<div class="mt8" style="opacity:.9">' + esc(q.explain) + '</div>';
  html += '</div>';
  return html;
}

var saveSessionSoon = debounce(function () { saveSession(); }, 500);

function bindPractice(view) {
  var run = S.run;
  var q = qById(run.items[run.idx].qid);

  view.addEventListener('input', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-fill')) {
      var i = parseInt(el.getAttribute('data-fill'), 10);
      var blanks = Math.max(1, q.blanks || 1);
      var arr = Array.isArray(run.answers[q.id]) ? run.answers[q.id].slice() : [];
      while (arr.length < blanks) arr.push('');
      arr[i] = el.value;
      run.answers[q.id] = arr;
      if (run.instant) run.checked[q.id] = false;
      saveSessionSoon();
    } else if (el.hasAttribute('data-short')) {
      run.answers[q.id] = el.value;
      if (run.instant) run.checked[q.id] = false;
      saveSessionSoon();
    }
  });

  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');

    if (act === 'pick') {
      if (run.instant && run.checked[q.id]) return;
      var key = t.getAttribute('data-key');
      var cur = String(run.answers[q.id] || '').toUpperCase();
      var next = cur.indexOf(key) >= 0 ? cur.replace(key, '') : (cur + key).split('').sort().join('');
      run.answers[q.id] = next;
      if (run.instant) run.checked[q.id] = true;
      saveSession();
      renderPractice();
    }
    else if (act === 'pick-judge') {
      if (run.instant && run.checked[q.id]) return;
      run.answers[q.id] = t.getAttribute('data-v');
      if (run.instant) run.checked[q.id] = true;
      saveSession();
      renderPractice();
    }
    else if (act === 'check') {
      run.checked[q.id] = true;
      saveSession();
      renderPractice();
    }
    else if (act === 'mark') {
      run.marked[q.id] = !run.marked[q.id];
      saveSession();
      renderPractice();
    }
    else if (act === 'jump') {
      goTo(parseInt(t.getAttribute('data-i'), 10));
    }
    else if (act === 'prev') goTo(run.idx - 1);
    else if (act === 'next') goTo(run.idx + 1);
    else if (act === 'submit') askSubmit();
    else if (act === 'quit') {
      confirmModal({
        title: '退出练习？',
        body: '进度会保存，下次可以在首页继续；但本次计时会从退出时开始继续累计。',
        okText: '退出',
        cancelText: '继续做题'
      }).then(function (ok) {
        if (!ok) return;
        accountTime();
        saveSession();
        stopTimer();
        toast('已保存进度');
        go('setup');
      });
    }
  });
}

function goTo(i) {
  var run = S.run;
  if (!run) return;
  if (i < 0 || i >= run.items.length) return;
  accountTime();
  run.idx = i;
  saveSession();
  renderPractice();
  window.scrollTo(0, 0);
}

function pickKey(key) {
  var run = S.run;
  if (!run || run.submitted) return;
  var q = qById(run.items[run.idx].qid);
  if (q.type !== 'choice') return;
  if (run.instant && run.checked[q.id]) return;
  var cur = String(run.answers[q.id] || '').toUpperCase();
  run.answers[q.id] = cur.indexOf(key) >= 0 ? cur.replace(key, '') : (cur + key).split('').sort().join('');
  if (run.instant) run.checked[q.id] = true;
  saveSession();
  renderPractice();
}

function askSubmit() {
  var run = S.run;
  if (!run) return;
  accountTime();
  var unanswered = run.items.filter(function (it) { return blankOf(run.answers[it.qid]); });
  var markedCount = Object.keys(run.marked).filter(function (k) { return run.marked[k]; }).length;
  var body = '共 ' + run.items.length + ' 题，用时 ' + fmtClock(Date.now() - run.startedAt) + '。';
  if (unanswered.length) body += '<br><b>还有 ' + unanswered.length + ' 题没有作答</b>（交卷后按错题计入）。';
  if (markedCount) body += '<br>有 ' + markedCount + ' 题被你标记了。';
  body += '<br>交卷后立即批改，主观题可以自己判分。';
  confirmModal({
    title: '交卷批改？',
    body: body,
    okText: '交卷',
    cancelText: '再检查一下'
  }).then(function (ok) { if (ok) finishRun(); });
}

function finishRun() {
  var run = S.run;
  if (!run) return;
  run.submitted = true;
  accountTime();
  run.finishedAt = Date.now();
  stopTimer();
  clearSession();
  var result = gradeRun(run);
  S.last = result;
  pushHistory(result);
  go('result');
}

function practiceKeys(e) {
  if (S.step !== 'practice' || !S.run || S.run.submitted) return;
  var tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'input' || tag === 'select') {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); askSubmit(); }
    return;
  }
  var run = S.run;
  var q = qById(run.items[run.idx].qid);
  if (!q) return;
  var k = e.key.toUpperCase();
  if (q.type === 'choice') {
    if (/^[A-H]$/.test(k)) { e.preventDefault(); pickKey(k); }
    else if (/^[1-8]$/.test(k)) { e.preventDefault(); pickKey('ABCDEFGH'[parseInt(k, 10) - 1]); }
  } else if (q.type === 'judge') {
    if (k === '1' || k === 'T' || k === 'Y') { e.preventDefault(); run.answers[q.id] = '正确'; if (run.instant) run.checked[q.id] = true; saveSession(); renderPractice(); }
    if (k === '2' || k === 'F' || k === 'N') { e.preventDefault(); run.answers[q.id] = '错误'; if (run.instant) run.checked[q.id] = true; saveSession(); renderPractice(); }
  }
  if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(run.idx - 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(run.idx + 1); }
}
