/* =============================================================================
   05 校对：题库编辑
   ========================================================================== */

var QD_EDITOR_FILTERS = [
  { key: 'all', text: '全部' },
  { key: 'choice', text: '选择' },
  { key: 'judge', text: '判断' },
  { key: 'fill', text: '填空' },
  { key: 'short', text: '主观' },
  { key: 'missing', text: '缺答案' }
];

function filteredQuestions() {
  var bank = S.bank;
  if (!bank) return [];
  var kw = (S.ed.q || '').trim().toLowerCase();
  return bank.questions.filter(function (q) {
    if (S.ed.filter === 'missing') { if (q.answer) return false; }
    else if (S.ed.filter !== 'all' && q.type !== S.ed.filter) return false;
    if (kw && q.stem.toLowerCase().indexOf(kw) < 0) return false;
    return true;
  });
}

function renderEditor() {
  var view = resetView();
  if (!S.bank) { go('import'); return; }
  var bank = S.bank;
  var st = qdStats(bank);
  var list = filteredQuestions();

  var html = '<section class="card pad editor-head">' +
    '<div class="row space wrap top">' +
      '<div class="grow">' +
        '<div class="row gap8 wrap"><h2>校对题目</h2>' +
          '<span class="badge">共 ' + st.total + ' 题</span>' +
          (st.missing ? '<span class="badge bad">缺答案 ' + st.missing + '</span>' : '<span class="badge ok">答案齐全</span>') +
        '</div>' +
        '<input class="input mt8" data-edit="title" value="' + esc(bank.title) + '" style="max-width:460px;font-weight:600" aria-label="题库名称">' +
        '<p class="muted tiny mt8">识别结果仅供参考，建议快速过一遍。点选项左边的字母可直接把它设为正确答案；改完自动保存在本机。</p>' +
      '</div>' +
      '<div class="row wrap gap8">' +
        '<button type="button" class="btn line sm" data-act="view-raw">查看原文</button>' +
        '<button type="button" class="btn line sm" data-act="bulk-answer">批量填答案</button>' +
        '<button type="button" class="btn line sm" data-act="export-bank">导出题库</button>' +
        '<button type="button" class="btn line sm" data-act="import-json">导入题库</button>' +
        '<button type="button" class="btn primary" data-act="to-setup">去设置练习 →</button>' +
      '</div>' +
    '</div>' +
    '<div class="row wrap gap8 mt16">' +
      '<div class="seg">' + QD_EDITOR_FILTERS.map(function (f) {
        return '<button type="button" class="' + (S.ed.filter === f.key ? 'on' : '') + '" data-act="set-filter" data-f="' + f.key + '">' + f.text + '</button>';
      }).join('') + '</div>' +
      '<input class="input sm" id="edSearch" data-edit="search" value="' + esc(S.ed.q) + '" placeholder="搜索题干…" style="max-width:200px">' +
      '<span class="grow"></span>' +
      '<button type="button" class="btn ghost sm" data-act="go-import">重新导入</button>' +
    '</div>' +
  '</section>';

  html += '<div class="qlist">';
  if (!list.length) {
    html += '<div class="card empty">没有符合条件的题目</div>';
  } else {
    list.forEach(function (q) { html += questionCardHtml(q); });
  }
  html += '</div>';

  html += '<section class="card pad mt16"><div class="row space wrap">' +
    '<span class="muted small">显示 ' + list.length + ' / ' + st.total + ' 题 · 修改已自动保存</span>' +
    '<div class="row gap8">' +
      '<button type="button" class="btn line sm" data-act="export-bank">导出题库 JSON</button>' +
      '<button type="button" class="btn primary" data-act="to-setup">开始练习 →</button>' +
    '</div>' +
  '</div></section>';

  view.innerHTML = html;
  bindEditor(view);
}

function questionCardHtml(q) {
  var idx = S.bank.questions.indexOf(q);
  var typeLabel = QD_TYPE_LABEL[q.type] || '主观';
  var h = '<div class="qcard" data-qid="' + esc(q.id) + '">';

  h += '<div class="qcard-head">' +
    '<span class="qno">' + (q.no || idx + 1) + '</span>' +
    '<span class="badge ' + esc(q.type) + '">' + typeLabel + '</span>' +
    '<select class="select sm" data-edit="type" data-qid="' + esc(q.id) + '" style="width:98px" aria-label="题型">' +
      ['choice', 'judge', 'fill', 'short'].map(function (t) {
        return '<option value="' + t + '"' + (q.type === t ? ' selected' : '') + '>' + QD_TYPE_FULL[t] + '</option>';
      }).join('') +
    '</select>' +
    '<input class="input sm topic-input" data-edit="topic" data-qid="' + esc(q.id) + '" value="' + esc(q.topic) + '" placeholder="知识点" aria-label="知识点">' +
    '<span class="grow"></span>' +
    '<button type="button" class="btn xs" data-act="q-up" data-qid="' + esc(q.id) + '" title="上移">↑</button>' +
    '<button type="button" class="btn xs" data-act="q-down" data-qid="' + esc(q.id) + '" title="下移">↓</button>' +
    '<button type="button" class="btn xs" data-act="q-del" data-qid="' + esc(q.id) + '" title="删除这题">删除</button>' +
  '</div>';

  h += '<textarea class="textarea qstem" data-edit="stem" data-qid="' + esc(q.id) + '" placeholder="题干" rows="2" style="min-height:52px">' + esc(q.stem) + '</textarea>';

  if (q.type === 'choice') {
    h += '<div class="qopts">';
    q.options.forEach(function (o) {
      var on = (q.answer || '').toUpperCase().indexOf(o.key) >= 0;
      h += '<div class="qopt-row" data-key="' + esc(o.key) + '">' +
        '<button type="button" class="opt-key' + (on ? ' correct' : '') + '" data-act="opt-correct" data-qid="' + esc(q.id) + '" data-key="' + esc(o.key) + '" title="设为正确答案">' + esc(o.key) + '</button>' +
        '<input class="input" data-edit="opt" data-qid="' + esc(q.id) + '" data-key="' + esc(o.key) + '" value="' + esc(o.text) + '" placeholder="选项内容">' +
        '<button type="button" class="btn xs" data-act="opt-del" data-qid="' + esc(q.id) + '" data-key="' + esc(o.key) + '" title="删除选项">✕</button>' +
      '</div>';
    });
    h += '</div>' +
      '<button type="button" class="btn ghost sm mt8" data-act="opt-add" data-qid="' + esc(q.id) + '">+ 添加选项</button>';
  }

  h += '<div class="qmeta-row">';
  if (q.type === 'judge') {
    h += '<div class="answer-box label">答案</div>' +
      '<div class="judge-pick">' +
        '<button type="button" class="' + (q.answer === '正确' ? 'on' : '') + '" data-act="ans-judge" data-qid="' + esc(q.id) + '" data-val="正确">正确</button>' +
        '<button type="button" class="' + (q.answer === '错误' ? 'on bad' : '') + '" data-act="ans-judge" data-qid="' + esc(q.id) + '" data-val="错误">错误</button>' +
      '</div>';
  } else {
    var multi = q.type === 'choice' && (q.answer || '').length > 1;
    h += '<div class="answer-box label">答案</div>' +
      '<input class="input sm ans' + (multi ? ' multi' : '') + (q.answer ? '' : ' missing') + '" data-edit="answer" data-qid="' + esc(q.id) + '" value="' + esc(q.answer) + '" placeholder="' + (q.type === 'choice' ? '如 A 或 AB' : q.type === 'fill' ? '填空答案，多个空用 / 分隔' : '参考答案 / 评分要点') + '" aria-label="答案">';
  }
  if (!q.answer) h += '<span class="chip warn">未填答案</span>';
  h += '</div>';

  h += '<textarea class="textarea tiny mt8" data-edit="explain" data-qid="' + esc(q.id) + '" placeholder="解析（可选，复盘时会显示）" rows="1" style="min-height:40px;font-size:12.5px">' + esc(q.explain) + '</textarea>';

  h += '</div>';
  return h;
}

function rerenderEditor() {
  var y = window.scrollY;
  renderEditor();
  window.scrollTo(0, y);
}

function bindEditor(view) {
  var search = view.querySelector('#edSearch');
  if (search) {
    search.addEventListener('input', debounce(function () {
      S.ed.q = search.value;
      rerenderEditor();
      var again = document.getElementById('edSearch');
      if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
    }, 260));
  }

  view.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.getAttribute) return;
    var field = el.getAttribute('data-edit');
    if (!field || field === 'search' || field === 'type') return;
    var bank = S.bank;
    if (!bank) return;
    if (field === 'title') { bank.title = el.value; saveBankSoon(); return; }
    var qid = el.getAttribute('data-qid');
    var q = bank.questions.filter(function (x) { return x.id === qid; })[0];
    if (!q) return;
    if (field === 'stem') q.stem = el.value;
    else if (field === 'answer') {
      q.answer = el.value;
      el.classList.toggle('missing', !el.value.trim());
    }
    else if (field === 'topic') q.topic = el.value;
    else if (field === 'explain') q.explain = el.value;
    else if (field === 'opt') {
      var key = el.getAttribute('data-key');
      q.options.forEach(function (o) { if (o.key === key) o.text = el.value; });
    }
    saveBankSoon();
  });

  view.addEventListener('change', function (e) {
    var el = e.target;
    if (!el.getAttribute || el.getAttribute('data-edit') !== 'type') return;
    var qid = el.getAttribute('data-qid');
    var q = S.bank.questions.filter(function (x) { return x.id === qid; })[0];
    if (!q) return;
    var t = el.value;
    if (t === 'choice' && !q.options.length) {
      q.options = ['A', 'B', 'C', 'D'].map(function (k) { return { key: k, text: '' }; });
    }
    if (t === 'judge') {
      var a = qdNormalizeAnswer(q.answer, 'judge');
      q.answer = a === '正确' || a === '错误' ? a : '';
    }
    if (t !== 'choice' && t !== 'judge') q.answer = qdNormalizeAnswer(q.answer, t);
    q.type = t;
    saveBank();
    rerenderEditor();
  });

  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    var bank = S.bank;
    var qid = t.getAttribute('data-qid');
    var q = bank && qid ? bank.questions.filter(function (x) { return x.id === qid; })[0] : null;

    if (act === 'to-setup') go('setup');
    else if (act === 'go-import') go('import');
    else if (act === 'set-filter') {
      S.ed.filter = t.getAttribute('data-f');
      rerenderEditor();
    }
    else if (act === 'view-raw') openRawModal();
    else if (act === 'bulk-answer') openBulkAnswerModal();
    else if (act === 'export-bank') {
      downloadFile(safeFileName((bank.title || '题库') + '.json'), bankToJson(), 'application/json');
      toast('已导出题库 JSON', 'ok');
    }
    else if (act === 'import-json') {
      var input = document.getElementById('jsonInput');
      if (input) input.click();
    }
    else if (act === 'opt-correct') {
      if (!q) return;
      var key = t.getAttribute('data-key');
      var cur = (q.answer || '').toUpperCase();
      if (cur.indexOf(key) >= 0) q.answer = cur.replace(key, '');
      else q.answer = (cur + key).split('').sort().join('');
      q.answerSrc = q.answerSrc || 'manual';
      saveBank();
      rerenderEditor();
    }
    else if (act === 'opt-add') {
      if (!q) return;
      var used = q.options.map(function (o) { return o.key; });
      var next = 'ABCDEFGH'.split('').filter(function (k) { return used.indexOf(k) < 0; })[0];
      if (!next) { toast('最多支持 8 个选项', 'bad'); return; }
      q.options.push({ key: next, text: '' });
      saveBank();
      rerenderEditor();
    }
    else if (act === 'opt-del') {
      if (!q) return;
      var delKey = t.getAttribute('data-key');
      if (q.options.length <= 2) { toast('选择题至少保留 2 个选项', 'bad'); return; }
      q.options = q.options.filter(function (o) { return o.key !== delKey; });
      q.answer = (q.answer || '').toUpperCase().replace(delKey, '');
      saveBank();
      rerenderEditor();
    }
    else if (act === 'ans-judge') {
      if (!q) return;
      q.answer = t.getAttribute('data-val');
      saveBank();
      rerenderEditor();
    }
    else if (act === 'q-up' || act === 'q-down') {
      if (!q) return;
      var arr = bank.questions;
      var i = arr.indexOf(q);
      var j = act === 'q-up' ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      arr[i] = arr[j]; arr[j] = q;
      arr.forEach(function (x, k) { x.seq = k + 1; });
      saveBank();
      rerenderEditor();
    }
    else if (act === 'q-del') {
      if (!q) return;
      confirmModal({
        title: '删除这道题？',
        body: '「' + esc(q.stem.slice(0, 40)) + (q.stem.length > 40 ? '…' : '') + '」将从题库中移除。',
        okText: '删除',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        bank.questions = bank.questions.filter(function (x) { return x.id !== qid; });
        bank.questions.forEach(function (x, k) { x.seq = k + 1; });
        saveBank();
        rerenderEditor();
      });
    }
  });
}

/* ---------- 弹层：原文 / 批量答案 ---------- */

function openRawModal() {
  if (!S.bank) return;
  var raw = S.bank.rawText || '';
  if (!raw) {
    openModal({
      title: '没有保存原文',
      body: '<p>这份题库是手动录入或从 JSON 导入的，没有原始文本可供重新识别。</p>',
      foot: '<button type="button" class="btn line" data-modal-close="1">关闭</button>'
    });
    return;
  }
  openModal({
    title: '原文与重新识别',
    wide: true,
    body: '<div class="alert info"><div>下面是导入时保存的原文。如果识别有偏差，可以在原文里调整题号/选项格式，再点「重新识别」覆盖当前题库。</div></div>' +
      '<textarea class="textarea" id="rawArea" style="min-height:300px;margin-top:12px;font-size:12.5px">' + esc(raw) + '</textarea>',
    foot: '<button type="button" class="btn line" data-modal-close="1">关闭</button>' +
      '<button type="button" class="btn danger" data-act="raw-reparse">重新识别并覆盖</button>',
    onMount: function (api) {
      api.el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-act]');
        if (!t) return;
        if (t.getAttribute('data-act') === 'raw-reparse') {
          var txt = api.$('#rawArea').value;
          api.close();
          confirmModal({
            title: '覆盖当前题库？',
            body: '重新识别会覆盖你刚才对题目的修改。',
            okText: '覆盖',
            danger: true
          }).then(function (ok) { if (ok) importText(txt, S.bank.source || '重新识别'); });
        }
      });
    }
  });
}

function openBulkAnswerModal() {
  if (!S.bank) return;
  openModal({
    title: '批量填写答案',
    wide: true,
    body: '<p class="muted small">每行一个答案，格式如 <code>1.A</code>、<code>2.AB</code>、<code>3.正确</code>、<code>4.50</code>；也可以写在一行里用空格隔开。题号对应题库中的题号。</p>' +
      '<textarea class="textarea" id="bulkArea" style="min-height:200px;margin-top:12px" placeholder="1.A&#10;2.正确&#10;3.1/2&#10;4.50"></textarea>',
    foot: '<button type="button" class="btn line" data-modal-close="1">取消</button>' +
      '<button type="button" class="btn primary" data-act="bulk-go">应用答案</button>',
    onMount: function (api) {
      api.el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-act]');
        if (!t) return;
        if (t.getAttribute('data-act') === 'bulk-go') {
          var n = applyBulkAnswers(api.$('#bulkArea').value);
          api.close();
          toast(n ? '已填写 ' + n + ' 道题的答案' : '没有识别到答案行', n ? 'ok' : 'bad');
          rerenderEditor();
        }
      });
    }
  });
}

function applyBulkAnswers(text) {
  var count = 0;
  var lines = String(text || '').split(/[\n;；]+/);
  lines.forEach(function (line) {
    line = line.trim();
    if (!line) return;
    var tokens = line.split(/[,，\s]+/).filter(Boolean);
    tokens.forEach(function (tok) {
      var m = tok.match(/^(\d{1,3})[.、．:：)）]?(.+)$/);
      if (!m) return;
      var no = parseInt(m[1], 10);
      var raw = m[2].trim();
      var q = S.bank.questions.filter(function (x) { return x.no === no; })[0];
      if (!q || !raw) return;
      var ans;
      if (q.type === 'choice') ans = (raw.toUpperCase().match(/[A-H]/g) || []).join('');
      else if (q.type === 'judge') {
        ans = /^(正确|对|√|T|true)/i.test(raw) ? '正确'
          : /^(错误|错|×|F|false)/i.test(raw) ? '错误'
          : qdNormalizeAnswer(raw, 'judge');
      } else ans = qdNormalizeAnswer(raw, q.type);
      if (ans) { q.answer = ans; q.answerSrc = 'bulk'; count++; }
    });
  });
  if (count) saveBank();
  return count;
}
