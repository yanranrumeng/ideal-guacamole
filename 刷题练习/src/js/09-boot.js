/* =============================================================================
   09 启动：步骤切换、全局事件、键盘
   ========================================================================== */

var QD_STEPS = [
  { key: 'import', text: '导入题库' },
  { key: 'editor', text: '校对题目' },
  { key: 'setup', text: '练习设置' },
  { key: 'practice', text: '答题' },
  { key: 'result', text: '报告' }
];

function canGo(step) {
  if (step === 'import') return true;
  if (step === 'editor' || step === 'setup') return !!S.bank;
  if (step === 'practice') return !!S.run && !S.run.submitted;
  if (step === 'result') return !!S.last;
  return false;
}

function renderSteps() {
  var wrap = document.getElementById('steps');
  if (!wrap) return;
  var cur = QD_STEPS.map(function (s) { return s.key; }).indexOf(S.step);
  wrap.innerHTML = QD_STEPS.map(function (s, i) {
    var ok = canGo(s.key);
    var cls = 'step-chip' + (s.key === S.step ? ' active' : '') + (i < cur ? ' done' : '');
    return '<button type="button" class="' + cls + '" data-step="' + s.key + '"' + (ok ? '' : ' disabled') + '>' +
      '<i>' + (i < cur ? '✓' : (i + 1)) + '</i><span>' + s.text + '</span></button>';
  }).join('');
}

function go(step) {
  if (!canGo(step)) {
    if (step === 'editor' || step === 'setup') step = 'import';
    else if (step === 'practice') step = S.bank ? 'setup' : 'import';
    else if (step === 'result') step = S.bank ? 'setup' : 'import';
  }
  if (S.step === 'practice' && step !== 'practice' && S.run && !S.run.submitted) {
    accountTime();
    saveSession();
    stopTimer();
  }
  S.step = step;
  renderSteps();
  try {
    if (step === 'import') renderImport();
    else if (step === 'editor') renderEditor();
    else if (step === 'setup') renderSetup();
    else if (step === 'practice') renderPractice();
    else if (step === 'result') renderResult();
  } catch (err) {
    console.error(err);
    toast('页面渲染出错：' + err.message, 'bad');
  }
  window.scrollTo(0, 0);
}

/* ---------- 顶部操作 ---------- */

function openHelp() {
  openModal({
    title: '使用说明',
    wide: true,
    body:
      '<h4>1. 导入题目</h4>' +
      '<p class="muted small">把试卷的 PDF / Word（.docx）/ TXT 拖进首页的方框，或者点「粘贴题目文本」把题目复制进来。' +
      'PDF 需要是文字版（能选中文字），扫描图片版请先用 OCR 转成文字。</p>' +
      '<h4 class="mt16">2. 校对</h4>' +
      '<p class="muted small">自动识别有时会把答案或选项弄错。在校对页可以改题干、选项、答案和知识点；' +
      '选择题点选项左边的字母就能把它设为正确答案。题库会保存在本机浏览器里，下次打开还在。</p>' +
      '<h4 class="mt16">3. 练习</h4>' +
      '<p class="muted small">可以选正序/乱序、是否打乱选项顺序、本次题量，还能开启「即时反馈」。' +
      '练习页按题计时，右上角是本次总用时；答题卡能直接跳到某一题，标记的题会显示小黄点。</p>' +
      '<h4 class="mt16">4. 批改与复盘</h4>' +
      '<p class="muted small">交卷后自动批改选择题、判断题、填空题，主观题可以自己判分。' +
      '报告里有正确率、错误率、用时、平均每题用时，以及错题按知识点的分布和针对性建议；错题可以一键重练。</p>' +
      '<h4 class="mt16">键盘</h4>' +
      '<p class="muted small"><span class="kbd">A</span>–<span class="kbd">D</span> 或 <span class="kbd">1</span>–<span class="kbd">4</span> 选择选项 · ' +
      '<span class="kbd">←</span><span class="kbd">→</span> 切题 · <span class="kbd">Ctrl</span>+<span class="kbd">Enter</span> 交卷 · <span class="kbd">Esc</span> 关闭弹窗</p>' +
      '<h4 class="mt16">分享与隐私</h4>' +
      '<p class="muted small">这是一个单文件网页，把 HTML 文件发给同学，双击就能用，不需要联网、不需要安装。' +
      '题库与练习记录只保存在各自的浏览器里（localStorage），不会上传到任何服务器；清除浏览器数据会一并清空。</p>',
    foot: '<button type="button" class="btn primary" data-modal-close="1">知道了</button>'
  });
}

/* ---------- 键盘 ---------- */

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    var masks = document.querySelectorAll('.modal-mask');
    if (masks.length) {
      var last = masks[masks.length - 1];
      var closeBtn = last.querySelector('[data-modal-close]');
      if (closeBtn) closeBtn.click();
      return;
    }
  }
  if (typeof practiceKeys === 'function') practiceKeys(e);
});

/* ---------- 启动 ---------- */

function bootApp() {
  loadCfg();
  S.history = loadHistory();
  var b = loadBank();
  if (b) { S.bank = b; S.rawText = b.rawText || ''; }
  S.last = S.history[0] || null;

  var steps = document.getElementById('steps');
  if (steps) {
    steps.addEventListener('click', function (e) {
      var t = e.target.closest('[data-step]');
      if (!t || t.disabled) return;
      var step = t.getAttribute('data-step');
      if (S.step === 'practice' && step !== 'practice' && S.run && !S.run.submitted) {
        confirmModal({
          title: '离开练习？',
          body: '当前进度会保存，下次可以继续；本次计时会暂停在退出时。',
          okText: '离开',
          cancelText: '继续答题'
        }).then(function (ok) {
          if (!ok) return;
          stopTimer();
          go(step);
        });
        return;
      }
      if (step === 'practice') {
        var sess = loadSession();
        if (sess) tryResume(true);
        else if (S.bank) startPractice('normal');
        return;
      }
      if (step === 'result' && S.last === null) return;
      go(step);
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'help') openHelp();
    else if (act === 'top-import') {
      if (S.step === 'practice' && S.run && !S.run.submitted) {
        confirmModal({
          title: '离开练习？',
          body: '当前进度会保存，下次可以继续。',
          okText: '离开',
          cancelText: '继续答题'
        }).then(function (ok) { if (ok) { stopTimer(); go('import'); } });
      } else go('import');
    }
  });

  var brand = document.getElementById('brand');
  if (brand) brand.addEventListener('click', function () { go('import'); });

  var fileInput = document.getElementById('fileInput');
  if (fileInput) {
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files.length) importFiles(fileInput.files);
      fileInput.value = '';
    });
  }

  var jsonInput = document.getElementById('jsonInput');
  if (jsonInput) {
    jsonInput.addEventListener('change', function () {
      var f = jsonInput.files && jsonInput.files[0];
      if (!f) return;
      f.text().then(function (text) {
        try {
          var bank = bankFromJson(text);
          S.bank = bank;
          S.rawText = '';
          saveBank();
          clearSession();
          toast('已导入题库：' + bank.questions.length + ' 道题', 'ok');
          go('editor');
        } catch (err) {
          toast(err.message, 'bad');
        }
      });
      jsonInput.value = '';
    });
  }

  window.addEventListener('beforeunload', function () {
    if (S.run && !S.run.submitted) {
      accountTime();
      saveSession();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && S.run && !S.run.submitted) {
      accountTime();
      saveSession();
    }
  });

  renderSteps();
  go('import');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
