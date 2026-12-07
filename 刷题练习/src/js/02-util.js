/* =============================================================================
   02 工具层：全局状态、格式化、弹层、存储、图标
   ========================================================================== */

var S = {
  step: 'import',
  bank: null,
  rawText: '',
  ed: { filter: 'all', q: '' },
  cfg: { order: 'shuffle', shuffleOptions: true, count: 'all', instant: false },
  run: null,
  last: null,
  history: [],
  pendingResume: null
};

var QD_TYPE_LABEL = { choice: '选择', judge: '判断', fill: '填空', short: '主观' };
var QD_TYPE_FULL = { choice: '选择题', judge: '判断题', fill: '填空题', short: '主观题' };

/* 每次整块重渲染前把 #view 换成一个干净的同名节点，
   这样旧的事件委托会随旧节点一起被丢弃，避免监听器越叠越多 */
function resetView() {
  var el = document.getElementById('view');
  if (!el || !el.parentNode) return el;
  var fresh = el.cloneNode(false);
  el.parentNode.replaceChild(fresh, el);
  return fresh;
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function fmtClock(ms) {
  var s = Math.max(0, Math.floor(ms / 1000));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(ss) : pad2(m) + ':' + pad2(ss);
}

function fmtDuration(ms) {
  var s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return s + ' 秒';
  var m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? m + ' 分 ' + r + ' 秒' : m + ' 分';
  var h = Math.floor(m / 60);
  return h + ' 小时 ' + (m % 60) + ' 分';
}

function fmtPct(x) {
  if (!isFinite(x)) return '—';
  return Math.round(x * 100) + '%';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function shuffle(arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function debounce(fn, wait) {
  var timer = null;
  return function () {
    var args = arguments, ctx = this;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(ctx, args); }, wait);
  };
}

function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

/* ---------- 存储 ---------- */

function lsGet(key, fallback) {
  try {
    var v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) { return fallback; }
}

function lsSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch (e) { return false; }
}

function lsDel(key) {
  try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
}

/* ---------- 提示 ---------- */

function toast(msg, kind) {
  var root = document.getElementById('toastRoot');
  if (!root) return;
  var el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(function () {
    el.style.transition = 'opacity .25s';
    el.style.opacity = '0';
    setTimeout(function () { el.remove(); }, 280);
  }, 2300);
}

function showBusy(text) {
  var old = document.getElementById('busyOverlay');
  if (old) {
    var t = old.querySelector('#busyText');
    if (t) t.textContent = text || '处理中…';
    return;
  }
  var el = document.createElement('div');
  el.id = 'busyOverlay';
  el.className = 'busy';
  el.innerHTML = '<div class="spinner"></div><div id="busyText">' + esc(text || '处理中…') + '</div>';
  document.body.appendChild(el);
}

function hideBusy() {
  var el = document.getElementById('busyOverlay');
  if (el) el.remove();
}

/* ---------- 弹层 ---------- */

var QD_MODAL_COUNT = 0;

function openModal(opts) {
  var root = document.getElementById('modalRoot');
  if (!root) return null;
  var mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML =
    '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
      '<div class="modal-head">' +
        '<h3>' + esc(opts.title || '') + '</h3>' +
        '<button type="button" class="btn ghost sm" data-modal-close="1" aria-label="关闭">✕</button>' +
      '</div>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      (opts.foot ? '<div class="modal-foot">' + opts.foot + '</div>' : '') +
    '</div>';
  root.appendChild(mask);
  QD_MODAL_COUNT++;
  document.body.style.overflow = 'hidden';

  function close() {
    if (!mask.parentNode) return;
    mask.remove();
    QD_MODAL_COUNT = Math.max(0, QD_MODAL_COUNT - 1);
    if (!QD_MODAL_COUNT) document.body.style.overflow = '';
    if (opts.onClose) { try { opts.onClose(); } catch (e) { console.warn(e); } }
  }

  mask.addEventListener('click', function (e) {
    if (e.target === mask || (e.target.closest && e.target.closest('[data-modal-close]'))) close();
  });

  var api = {
    el: mask,
    close: close,
    $: function (sel) { return mask.querySelector(sel); },
    $$: function (sel) { return Array.prototype.slice.call(mask.querySelectorAll(sel)); }
  };

  if (opts.onMount) { try { opts.onMount(api); } catch (e) { console.warn(e); } }
  var focusEl = mask.querySelector('textarea, input:not([type=file]), select');
  if (focusEl) setTimeout(function () { try { focusEl.focus(); } catch (e) {} }, 80);
  return api;
}

function confirmModal(opts) {
  return new Promise(function (resolve) {
    var api = openModal({
      title: opts.title || '确认',
      body: '<p>' + (opts.body || '') + '</p>',
      foot: '<button type="button" class="btn line" data-act="modal-cancel">' + esc(opts.cancelText || '取消') + '</button>' +
            '<button type="button" class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-act="modal-ok">' + esc(opts.okText || '确定') + '</button>',
      onClose: function () { resolve(false); },
      onMount: function (m) {
        m.el.addEventListener('click', function (e) {
          var t = e.target.closest('[data-act]');
          if (!t) return;
          if (t.getAttribute('data-act') === 'modal-ok') { resolve(true); m.close(); }
          else if (t.getAttribute('data-act') === 'modal-cancel') { resolve(false); m.close(); }
        });
      }
    });
    if (!api) resolve(false);
  });
}

/* ---------- 下载 ---------- */

function downloadFile(name, text, mime) {
  try {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 3000);
    return true;
  } catch (e) {
    toast('下载失败：' + e.message, 'bad');
    return false;
  }
}

function safeFileName(name) {
  return String(name || 'export').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
}

/* ---------- 图标 ---------- */

var QD_ICON = {
  upload: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#3d5afe" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  file: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#5b6478" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  target: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg>'
};
