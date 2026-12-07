/* =============================================================================
   04 导入：PDF / DOCX / TXT / MD / JSON 抽取文本 → 解析成题库
   ========================================================================== */

var QD_ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.json';
var QD_MAX_BYTES = 24 * 1024 * 1024;

/* ---------- DOCX：自己读 ZIP 中央目录 + DecompressionStream ---------- */

async function readZipEntry(arrayBuffer, wantName) {
  var dv = new DataView(arrayBuffer);
  var u8 = new Uint8Array(arrayBuffer);
  var eocd = -1;
  for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 DOCX 文件（找不到 ZIP 目录）');
  var count = dv.getUint16(eocd + 10, true);
  var cdOff = dv.getUint32(eocd + 16, true);
  var pos = cdOff;
  for (var k = 0; k < count; k++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    var method = dv.getUint16(pos + 10, true);
    var compSize = dv.getUint32(pos + 20, true);
    var nameLen = dv.getUint16(pos + 28, true);
    var extraLen = dv.getUint16(pos + 30, true);
    var commentLen = dv.getUint16(pos + 32, true);
    var localOff = dv.getUint32(pos + 42, true);
    var name = new TextDecoder('utf-8').decode(u8.subarray(pos + 46, pos + 46 + nameLen));
    if (name === wantName) {
      if (dv.getUint32(localOff, true) !== 0x04034b50) throw new Error('DOCX 结构损坏');
      var lNameLen = dv.getUint16(localOff + 26, true);
      var lExtraLen = dv.getUint16(localOff + 28, true);
      var start = localOff + 30 + lNameLen + lExtraLen;
      var data = u8.subarray(start, start + compSize);
      if (method === 0) return data;
      if (method === 8) {
        var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      }
      throw new Error('DOCX 使用了不支持的压缩方式（' + method + '）');
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('DOCX 中缺少 ' + wantName);
}

var W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

async function extractDocx(file) {
  var buf = await file.arrayBuffer();
  var bytes = await readZipEntry(buf, 'word/document.xml');
  var xml = new TextDecoder('utf-8').decode(bytes);
  var doc = new DOMParser().parseFromString(xml, 'application/xml');
  var paras = doc.getElementsByTagNameNS(W_NS, 'p');
  var out = [];
  for (var i = 0; i < paras.length; i++) {
    var ts = paras[i].getElementsByTagNameNS(W_NS, 't');
    var line = '';
    for (var j = 0; j < ts.length; j++) line += ts[j].textContent || '';
    out.push(line);
  }
  return out.join('\n');
}

/* ---------- PDF ---------- */

async function extractPdf(file) {
  if (!window.pdfjsLib) throw new Error('PDF 解析组件未加载，请改用「粘贴题目文本」');
  var buf = await file.arrayBuffer();
  var doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true }).promise;
  var pageCount = doc.numPages;
  if (pageCount > 300) { doc.destroy(); throw new Error('PDF 超过 300 页，建议拆分后再导入'); }
  var pages = [];
  try {
    for (var p = 1; p <= pageCount; p++) {
      if (p === 1 || p % 5 === 0) showBusy('正在读取 PDF 第 ' + p + '/' + pageCount + ' 页…');
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      var items = [];
      for (var i = 0; i < tc.items.length; i++) {
        var it = tc.items[i];
        if (!it.str || !it.str.trim()) continue;
        items.push({ x: it.transform[4], y: it.transform[5], w: it.width || 0, s: it.str });
      }
      items.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
      var lines = [];
      for (var k = 0; k < items.length; k++) {
        var cur = items[k];
        var last = lines[lines.length - 1];
        if (last && Math.abs(last.y - cur.y) <= 3.4) last.items.push(cur);
        else lines.push({ y: cur.y, items: [cur] });
      }
      var pageLines = [];
      for (var li = 0; li < lines.length; li++) {
        var l = lines[li];
        l.items.sort(function (a, b) { return a.x - b.x; });
        var text = '', prev = null;
        for (var m = 0; m < l.items.length; m++) {
          var o = l.items[m];
          if (prev) {
            var gap = o.x - (prev.x + prev.w);
            if (gap > 16) text += '  ';
            else if (gap > 2.5 && /[A-Za-z0-9]$/.test(text) && /^[A-Za-z0-9]/.test(o.s)) text += ' ';
          }
          text += o.s;
          prev = o;
        }
        text = text.replace(/\s+$/, '');
        if (text.trim()) pageLines.push(text);
      }
      pages.push(pageLines);
    }
  } finally {
    try { await doc.destroy(); } catch (e) { /* ignore */ }
  }

  var joined = pages.reduce(function (a, b) { return a.concat(b); }, []).join('');
  if (joined.replace(/\s/g, '').length < 30) {
    throw new Error('这份 PDF 没有可复制的文字（可能是扫描图片），请换一份文本版 PDF，或用「粘贴题目文本」');
  }

  if (pages.length >= 3) {
    var counts = {};
    pages.forEach(function (pl) {
      var seen = {};
      pl.forEach(function (line, idx) {
        if (idx > 2 && idx < pl.length - 3) return;
        var key = line.replace(/\s/g, '').slice(0, 40);
        if (!key) return;
        if (seen[key]) return;
        seen[key] = 1;
        counts[key] = (counts[key] || 0) + 1;
      });
    });
    var threshold = Math.ceil(pages.length * 0.55);
    pages = pages.map(function (pl) {
      return pl.filter(function (line, idx) {
        if (idx > 2 && idx < pl.length - 3) return true;
        var key = line.replace(/\s/g, '').slice(0, 40);
        return !(counts[key] >= threshold);
      });
    });
  }
  return pages.reduce(function (a, b) { return a.concat(b); }, []).join('\n');
}

/* ---------- 统一入口 ---------- */

async function extractFileText(file) {
  var name = (file.name || '').toLowerCase();
  if (file.size > QD_MAX_BYTES) throw new Error('文件超过 24MB，请拆分后再导入');
  if (/\.pdf$/.test(name)) return extractPdf(file);
  if (/\.docx$/.test(name)) return extractDocx(file);
  if (/\.doc$/.test(name)) throw new Error('不支持旧版 .doc，请用 Word 另存为 .docx 后再导入');
  if (/\.(txt|md|markdown|json)$/.test(name) || /^text\//.test(file.type)) return file.text();
  if (/^image\//.test(file.type)) throw new Error('暂不支持图片识别，请先转成文字版 PDF / TXT');
  return file.text();
}

async function importFile(file) {
  if (!file) return;
  try {
    showBusy('正在读取「' + file.name + '」…');
    var text = await extractFileText(file);
    hideBusy();
    if (/\.json$/i.test(file.name)) {
      var bank = bankFromJson(text);
      S.bank = bank;
      S.rawText = '';
      saveBank();
      clearSession();
      toast('已导入题库：' + bank.questions.length + ' 道题', 'ok');
      go('editor');
      return;
    }
    importText(text, file.name);
  } catch (err) {
    hideBusy();
    console.error(err);
    openModal({
      title: '这个文件没能读出来',
      body: '<div class="alert bad"><div><b>' + esc(err && err.message ? err.message : String(err)) + '</b></div></div>' +
        '<p class="muted small mt12">小提示：PDF 需要是能选中文字的版本（扫描件无法读取）；Word 请使用 .docx；也可以把题目直接复制粘贴进来。</p>',
      foot: '<button type="button" class="btn line" data-modal-close="1">知道了</button>' +
        '<button type="button" class="btn primary" data-act="paste-text">改为粘贴文本</button>'
    });
  }
}

function importText(text, sourceName) {
  text = String(text || '').replace(/\r\n?/g, '\n');
  if (text.replace(/\s/g, '').length < 10) {
    toast('内容太少，没能识别到题目', 'bad');
    return;
  }
  showBusy('正在识别题目…');
  var res;
  setTimeout(function () {
    try {
      res = parseQuestions(text);
    } catch (e) {
      hideBusy();
      toast('解析出错：' + e.message, 'bad');
      return;
    }
    hideBusy();
    var qs = res.questions || [];
    if (!qs.length) {
      openReparseModal(text, sourceName, 0);
      return;
    }
    var title = qdTitleFrom(text, sourceName);
    S.bank = newBank(title, sourceName || '手动粘贴', text, qs);
    S.rawText = text;
    saveBank();
    clearSession();
    var noAns = qs.filter(function (q) { return !q.answer; }).length;
    toast('识别到 ' + qs.length + ' 道题' + (noAns ? '，其中 ' + noAns + ' 道缺答案' : ''), 'ok');
    go('editor');
  }, 30);
}

/* ---------- 弹层：粘贴文本 / 重新解析 ---------- */

function openPasteModal() {
  openModal({
    title: '粘贴题目文本',
    wide: true,
    body: '<p class="muted small">直接复制试卷文字粘贴到这里即可。识别规则：题号 <code>1.</code> / <code>1、</code> / <code>第1题</code> 开头视为一题；选项 <code>A.</code>~<code>H.</code>；支持文末「参考答案」按题号批量对应答案。</p>' +
      '<textarea class="textarea" id="pasteArea" style="min-height:240px;margin-top:10px;font-size:13.5px" placeholder="1. 下列函数中，定义域为 R 的是（  ）&#10;A. y = 1/x&#10;B. y = √x&#10;C. y = x² + 1&#10;D. y = ln x&#10;&#10;2. 若 a > b，则 a² > b²。（  ）"></textarea>' +
      '<div class="alert info mt12"><div>有答案的话，建议在文末加一行「参考答案」再按题号列出，批改会更准确。</div></div>',
    foot: '<button type="button" class="btn line" data-modal-close="1">取消</button>' +
      '<button type="button" class="btn primary" data-act="paste-go">识别题目</button>',
    onMount: function (api) {
      api.el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-act]');
        if (!t) return;
        var act = t.getAttribute('data-act');
        if (act === 'paste-go') {
          var val = api.$('#pasteArea').value;
          if (!val.trim()) { toast('先粘贴一些内容', 'bad'); return; }
          api.close();
          importText(val, '手动粘贴');
        } else if (act === 'paste-text') {
          api.close();
          openPasteModal();
        }
      });
    }
  });
}

function openReparseModal(text, sourceName, foundCount) {
  openModal({
    title: foundCount ? '识别结果不太理想' : '没能识别出题目',
    wide: true,
    body: '<div class="alert warn"><div>自动识别出 <b>' + foundCount + '</b> 道题。可能是题号格式比较特殊，或文字是分栏、图片。你可以直接修改下面的原文，再点「重新识别」。</div></div>' +
      '<textarea class="textarea" id="reparseArea" style="min-height:260px;margin-top:12px;font-size:13px">' + esc(text.slice(0, 60000)) + '</textarea>' +
      '<p class="muted tiny mt8">提示：每道题以「1.」「1、」或「第1题」开头，选项用「A.」「B.」开头，识别率最高。</p>',
    foot: '<button type="button" class="btn line" data-modal-close="1">取消</button>' +
      '<button type="button" class="btn primary" data-act="reparse-go">重新识别</button>',
    onMount: function (api) {
      api.el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-act]');
        if (!t) return;
        if (t.getAttribute('data-act') === 'reparse-go') {
          var val = api.$('#reparseArea').value;
          api.close();
          importText(val, sourceName || '手动粘贴');
        }
      });
    }
  });
}

/* ---------- 导入视图 ---------- */

function renderImport() {
  var view = resetView();
  var bank = S.bank;
  var sess = loadSession();
  var html = '';

  html += '<section class="card hero">' +
    '<div>' +
      '<h2>把题目变成可以反复刷的题库</h2>' +
      '<p class="mt8">上传 <b>PDF / Word / TXT</b>，自动识别题干、选项、答案与解析，然后按<b>正序或乱序</b>开始练习。交卷后立刻批改，给出<b>用时、错误率</b>和易错知识点提示，错题可以一键重练。</p>' +
      '<div class="chips">' +
        '<span class="chip line">支持 PDF / DOCX / TXT / MD / JSON</span>' +
        '<span class="chip line">题号自动切分</span>' +
        '<span class="chip line">答案自动匹配</span>' +
        '<span class="chip line">离线可用 · 数据只存在本机</span>' +
      '</div>' +
      '<div class="row wrap gap8 mt16">' +
        '<button type="button" class="btn primary lg" data-act="pick-file">选择文件</button>' +
        '<button type="button" class="btn line lg" data-act="paste-text">粘贴题目文本</button>' +
        '<button type="button" class="btn ghost" data-act="demo-bank">用示例题库试试</button>' +
      '</div>' +
    '</div>' +
    '<div class="drop" id="dropZone" tabindex="0" role="button" aria-label="拖放文件到这里或点击选择文件">' +
      '<div class="drop-art">' + QD_ICON.upload + '</div>' +
      '<div class="drop-title">拖拽文件到这里</div>' +
      '<div class="drop-sub">或者点击选择文件。试卷、练习册的电子版都可以，最多 24MB</div>' +
      '<button type="button" class="btn line sm mt8" data-act="pick-file">浏览文件</button>' +
    '</div>' +
  '</section>';

  if (bank) {
    var st = qdStats(bank);
    html += '<section class="card pad mt16">' +
      '<div class="row space wrap">' +
        '<div>' +
          '<div class="row gap8"><h3>' + esc(bank.title) + '</h3>' +
            (bank.demo ? '<span class="badge">示例数据</span>' : '') +
          '</div>' +
          '<p class="muted small mt8">共 ' + st.total + ' 题 · ' + (bank.source ? '来源：' + esc(bank.source) : '手动录入') +
            ' · 最近更新 ' + new Date(bank.updatedAt).toLocaleString('zh-CN', { hour12: false }) + '</p>' +
        '</div>' +
        '<div class="row gap8">' +
          '<button type="button" class="btn primary" data-act="go-editor">预览/校对题目</button>' +
          '<button type="button" class="btn line" data-act="go-setup">开始练习</button>' +
          '<button type="button" class="btn ghost sm" data-act="clear-bank">清除题库</button>' +
        '</div>' +
      '</div>' +
      '<div class="chips">' +
        (st.choice ? '<span class="chip">选择 ' + st.choice + '</span>' : '') +
        (st.judge ? '<span class="chip">判断 ' + st.judge + '</span>' : '') +
        (st.fill ? '<span class="chip">填空 ' + st.fill + '</span>' : '') +
        (st.short ? '<span class="chip">主观 ' + st.short + '</span>' : '') +
        (st.missing ? '<span class="chip warn">缺答案 ' + st.missing + '</span>' : '<span class="chip ok">答案齐全</span>') +
      '</div>' +
    '</section>';
  }

  if (sess) {
    var done = Object.keys(sess.run.answers || {}).length;
    html += '<section class="card pad mt16">' +
      '<div class="row space wrap">' +
        '<div>' +
          '<div class="row gap8"><h3>发现未完成的练习</h3><span class="badge">' + esc(sess.bankTitle || '题库') + '</span></div>' +
          '<p class="muted small mt8">已答 ' + done + ' / ' + sess.run.items.length + ' 题，可以接着上次继续。</p>' +
        '</div>' +
        '<div class="row gap8">' +
          '<button type="button" class="btn primary" data-act="resume-session">继续上次</button>' +
          '<button type="button" class="btn ghost sm" data-act="drop-session">放弃</button>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  if (S.history.length) {
    html += '<section class="card pad mt16">' +
      '<div class="row space"><h3>最近的练习</h3>' +
        '<button type="button" class="btn ghost sm" data-act="see-history">在设置里看全部</button></div>' +
      '<div class="mt8">';
    S.history.slice(0, 5).forEach(function (h) {
      var acc = h.total ? (h.stats && h.stats.correct || 0) / h.total : 0;
      html += '<div class="hist-item">' +
        '<span class="dot ' + (acc >= 0.8 ? 'ok' : acc >= 0.5 ? '' : 'bad') + '"></span>' +
        '<div class="grow"><b>' + esc(h.bankTitle || '练习') + '</b>' +
          '<div class="tiny muted">' + new Date(h.at).toLocaleString('zh-CN', { hour12: false }) + ' · 用时 ' + fmtDuration(h.durationMs) + '</div></div>' +
        '<span class="pill">' + (h.stats ? fmtPct(h.stats.accuracy) : '—') + '</span>' +
        '<button type="button" class="btn xs" data-act="view-hist" data-id="' + esc(h.id) + '">查看</button>' +
      '</div>';
    });
    html += '</div></section>';
  }

  if (!bank) {
    html += '<section class="card pad mt16">' +
      '<div class="tips">' +
        '<h3>什么样的文件识别得最好？</h3>' +
        '<ul>' +
          '<li>题干以 <code>1.</code> <code>1、</code> <code>1．</code> 或 <code>第1题</code> 开头，一题一段。</li>' +
          '<li>选项以 <code>A.</code> <code>B.</code> <code>C.</code> <code>D.</code> 开头，可写在同一行。</li>' +
          '<li>文末有「参考答案」并按题号列出答案；没有答案也没关系，可以在校对页手动补齐。</li>' +
          '<li>PDF 需要是「文字版」——在阅读器里能选中文字才能读取；扫描图片版请先用 OCR 转成文字。</li>' +
        '</ul>' +
        '<div class="divider"></div>' +
        '<h3>为什么是单文件网页？</h3>' +
        '<p class="muted small">整个工具就是一个 HTML 文件，发给同学双击即可打开，不需要装软件、不需要联网。题库和练习记录保存在各自浏览器的本机存储里，不会上传到任何服务器。</p>' +
      '</div>' +
    '</section>';
  }

  view.innerHTML = html;
  bindImport(view);
}

function bindImport(view) {
  var drop = view.querySelector('#dropZone');
  var input = document.getElementById('fileInput');
  if (drop && input) {
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hot'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
    });
    drop.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) importFiles(files);
    });
  }
  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'pick-file') { if (input) input.click(); }
    else if (act === 'paste-text') openPasteModal();
    else if (act === 'demo-bank') {
      S.bank = normalizeBank(sampleBank());
      saveBank();
      S.rawText = '';
      clearSession();
      toast('已载入示例题库（示例数据，可先体验流程）', 'ok');
      go('editor');
    }
    else if (act === 'go-editor') go('editor');
    else if (act === 'go-setup') go('setup');
    else if (act === 'clear-bank') {
      confirmModal({
        title: '清除当前题库？',
        body: '题库和未完成的练习都会被删除，练习记录会保留。此操作不可撤销。',
        okText: '清除',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        clearBank();
        toast('已清除题库');
        renderImport();
      });
    }
    else if (act === 'resume-session') tryResume(true);
    else if (act === 'drop-session') {
      clearSession();
      toast('已放弃上次练习');
      renderImport();
    }
    else if (act === 'view-hist') {
      var rec = S.history.filter(function (h) { return h.id === t.getAttribute('data-id'); })[0];
      if (rec) openResult(rec);
    }
    else if (act === 'see-history') go('setup');
  });
}

function importFiles(files) {
  var list = Array.prototype.slice.call(files || []);
  if (!list.length) return;
  if (list.length > 1) toast('一次只能导入一个文件，已导入第一个');
  importFile(list[0]);
}
