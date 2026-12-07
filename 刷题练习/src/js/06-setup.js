/* =============================================================================
   06 练习设置 + 练习记录
   ========================================================================== */

var KEY_CFG = 'qdrill.cfg.v1';

function loadCfg() {
  var c = lsGet(KEY_CFG, null);
  if (c && typeof c === 'object') {
    S.cfg = {
      order: c.order === 'normal' ? 'normal' : 'shuffle',
      shuffleOptions: c.shuffleOptions !== false,
      count: c.count || 'all',
      instant: !!c.instant
    };
  }
}

function saveCfg() { lsSet(KEY_CFG, S.cfg); }

function countOptions(total) {
  var opts = [{ v: 'all', t: '全部（' + total + ' 题）' }];
  [5, 10, 20, 30, 50].forEach(function (n) {
    if (n < total) opts.push({ v: String(n), t: n + ' 题' });
  });
  return opts;
}

function renderSetup() {
  var view = resetView();
  if (!S.bank) { go('import'); return; }
  var bank = S.bank;
  var st = qdStats(bank);

  var html = '';

  html += '<section class="card pad">' +
    '<div class="row space wrap">' +
      '<div>' +
        '<h2>准备开始</h2>' +
        '<p class="muted small mt8">题库：<b>' + esc(bank.title) + '</b>' + (bank.demo ? '（示例数据）' : '') + ' · 共 ' + st.total + ' 题</p>' +
      '</div>' +
      '<button type="button" class="btn line sm" data-act="go-editor">回去校对题目</button>' +
    '</div>' +
  '</section>';

  html += '<div class="setup-grid">' +
    '<section class="card pad">' +
      '<h3>练习设置</h3>' +
      '<div class="setting-row">' +
        '<div><div class="label">题目顺序</div><div class="hint">乱序可以避免只记住题号顺序</div></div>' +
        '<div class="seg">' +
          '<button type="button" data-act="order" data-v="shuffle" class="' + (S.cfg.order === 'shuffle' ? 'on' : '') + '">乱序</button>' +
          '<button type="button" data-act="order" data-v="normal" class="' + (S.cfg.order === 'normal' ? 'on' : '') + '">正序</button>' +
        '</div>' +
      '</div>' +
      '<div class="setting-row">' +
        '<div><div class="label">打乱选项顺序</div><div class="hint">防止靠「A 选项」的位置蒙题</div></div>' +
        '<label class="switch"><input type="checkbox" data-cfg="shuffleOptions"' + (S.cfg.shuffleOptions ? ' checked' : '') + '><span class="track"></span></label>' +
      '</div>' +
      '<div class="setting-row">' +
        '<div><div class="label">本次题量</div><div class="hint">少量多次更适合重复性练习</div></div>' +
        '<select class="select" data-cfg="count" style="width:132px" aria-label="本次题量">' +
          countOptions(st.total).map(function (o) {
            return '<option value="' + o.v + '"' + (S.cfg.count === o.v ? ' selected' : '') + '>' + o.t + '</option>';
          }).join('') +
        '</select>' +
      '</div>' +
      '<div class="setting-row">' +
        '<div><div class="label">即时反馈</div><div class="hint">答完一题立刻显示对错与解析；关闭则交卷后统一批改</div></div>' +
        '<label class="switch"><input type="checkbox" data-cfg="instant"' + (S.cfg.instant ? ' checked' : '') + '><span class="track"></span></label>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<button type="button" class="btn primary lg block" data-act="start">开始练习</button>' +
      '<p class="muted tiny center mt8">按题计时，交卷后给出用时、错误率与错题知识点分析</p>' +
      (S.last && S.last.wrongCount ? '<button type="button" class="btn line block mt8" data-act="start-wrong">只练上次的 ' + S.last.wrongCount + ' 道错题</button>' : '') +
    '</section>' +

    '<section class="card pad">' +
      '<div class="row space"><h3>题库概况</h3>' +
        (bank.demo ? '<span class="badge">示例数据</span>' : '') + '</div>' +
      '<div class="mt12">' +
        '<div class="bank-stat"><span>选择题</span><b>' + st.choice + '</b></div>' +
        '<div class="bank-stat"><span>判断题</span><b>' + st.judge + '</b></div>' +
        '<div class="bank-stat"><span>填空题</span><b>' + st.fill + '</b></div>' +
        '<div class="bank-stat"><span>主观题</span><b>' + st.short + '</b></div>' +
        '<div class="bank-stat"><span>缺少答案</span><b>' + (st.missing || 0) + '</b></div>' +
      '</div>' +
      (st.missing ? '<div class="alert warn mt12"><div><b>' + st.missing + ' 道题没有标准答案</b>，交卷后这些题需要你自己判定对错。建议先去校对页补上。</div></div>' : '') +
      (st.topics && st.topics.length ? '<div class="chips">' + st.topics.slice(0, 10).map(function (t) {
        return '<span class="chip">' + esc(t.name) + ' · ' + t.count + '</span>';
      }).join('') + '</div>' : '') +
    '</section>' +
  '</div>';

  html += '<section class="card pad mt16">' +
    '<div class="row space">' +
      '<h3>练习记录</h3>' +
      (S.history.length ? '<button type="button" class="btn ghost sm" data-act="clear-hist">清空记录</button>' : '') +
    '</div>';
  if (!S.history.length) {
    html += '<div class="empty">还没有练习记录，完成一次练习后会显示在这里</div>';
  } else {
    html += '<div class="mt8">';
    S.history.forEach(function (h) {
      var acc = h.stats ? h.stats.accuracy : 0;
      html += '<div class="hist-item">' +
        '<span class="dot ' + (acc >= 0.8 ? 'ok' : acc >= 0.5 ? '' : 'bad') + '"></span>' +
        '<div class="grow"><b>' + esc(h.bankTitle || '练习') + '</b>' +
          '<div class="tiny muted">' + new Date(h.at).toLocaleString('zh-CN', { hour12: false }) +
            ' · ' + (h.mode === 'wrong' ? '错题重练 · ' : '') + '用时 ' + fmtDuration(h.durationMs) + '</div></div>' +
        '<span class="pill">正确 ' + h.stats.correct + '/' + h.total + ' · ' + fmtPct(acc) + '</span>' +
        '<button type="button" class="btn xs" data-act="view-hist" data-id="' + esc(h.id) + '">查看</button>' +
      '</div>';
    });
    html += '</div>';
  }
  html += '</section>';

  view.innerHTML = html;
  bindSetup(view);
}

function bindSetup(view) {
  view.addEventListener('change', function (e) {
    var el = e.target;
    var key = el.getAttribute && el.getAttribute('data-cfg');
    if (!key) return;
    if (el.type === 'checkbox') S.cfg[key] = el.checked;
    else S.cfg[key] = el.value;
    saveCfg();
  });

  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'order') {
      S.cfg.order = t.getAttribute('data-v');
      saveCfg();
      Array.prototype.forEach.call(view.querySelectorAll('[data-act="order"]'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-v') === S.cfg.order);
      });
    }
    else if (act === 'start') startPractice('normal');
    else if (act === 'start-wrong') startPractice('wrong');
    else if (act === 'go-editor') go('editor');
    else if (act === 'view-hist') {
      var rec = S.history.filter(function (h) { return h.id === t.getAttribute('data-id'); })[0];
      if (rec) openResult(rec);
    }
    else if (act === 'clear-hist') {
      confirmModal({
        title: '清空全部练习记录？',
        body: '练习记录（含成绩与答题详情）会被删除，题库不受影响。',
        okText: '清空',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        S.history = [];
        saveHistory();
        toast('已清空练习记录');
        renderSetup();
      });
    }
  });
}
