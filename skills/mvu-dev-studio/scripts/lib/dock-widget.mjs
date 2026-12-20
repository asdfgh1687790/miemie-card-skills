/**
 * ZCode 渲染层「🧱 MVU工坊」快捷按钮 + 可拖拽/可全屏浮动积木面板脚本生成器
 * 与 task-progress-monitor 按钮和谐共存：优先停靠在 #tpm-btn 左侧，否则停靠在上下文/换模型按钮左侧。
 */

export const MVU_WIDGET_ROOT_ID = 'zcode-mvu-studio-fab-root';
export const MVU_WIDGET_STYLE_ID = 'zcode-mvu-studio-fab-style';

export function buildMvuDockWidgetScript(studioUrl, apiOrigin) {
  return `(function(){
  var STUDIO_URL = ${JSON.stringify(studioUrl)};
  var API_ORIGIN = ${JSON.stringify(apiOrigin)};
  var ROOT_ID = ${JSON.stringify(MVU_WIDGET_ROOT_ID)};
  var STYLE_ID = ${JSON.stringify(MVU_WIDGET_STYLE_ID)};

  if (window.__ZCODE_MVU_STUDIO_CLEANUP__) {
    try { window.__ZCODE_MVU_STUDIO_CLEANUP__(); } catch (e) {}
  }
  var stale = document.getElementById(ROOT_ID);
  if (stale) stale.remove();
  var staleStyle = document.getElementById(STYLE_ID);
  if (staleStyle) staleStyle.remove();

  // ---- Composer helper: allow embedded studio to fill handoff prompt directly into ZCode input ----
  function getReactFiber(el) {
    if (!el) return null;
    var k = Object.keys(el).find(function(x){ return x.indexOf('__reactFiber') === 0; });
    return k ? el[k] : null;
  }

  function fillComposerText(text) {
    var inp = document.querySelector('[data-testid="v4-composer-input"]');
    if (!inp) return { ok: false, error: '未找到 ZCode 输入框' };
    var cur = getReactFiber(inp);
    for (var i = 0; i < 24 && cur; i++) {
      var p = cur.memoizedProps || {};
      if (p.inputApiRef && p.inputApiRef.current && typeof p.inputApiRef.current.setText === 'function') {
        try {
          p.inputApiRef.current.setText(String(text || ''));
          inp.focus();
          return { ok: true };
        } catch (e) {}
      }
      cur = cur.return;
    }
    try {
      inp.focus();
      document.execCommand('insertText', false, String(text || ''));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: '填入输入框失败' };
    }
  }

  // ---- Styles ----
  var css = [
    '#zcode-mvu-studio-fab-root, #zcode-mvu-studio-fab-root * { box-sizing: border-box; font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif; }',
    '#zcode-mvu-studio-fab-root { position: fixed; inset: 0; pointer-events: none; z-index: 999991; font-size: 12px; }',
    '#mvu-dock-btn {',
      ' position: fixed; pointer-events: auto; height: 28px; padding: 0 9px; border-radius: 8px;',
      ' display: inline-flex; align-items: center; gap: 5px; cursor: pointer; user-select: none;',
      ' font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap;',
      ' border: 1px solid rgba(128,128,128,.22); background: rgba(128,128,128,.10); color: inherit;',
      ' backdrop-filter: blur(8px); transition: background .15s, border-color .15s, box-shadow .15s;',
    '}',
    '#mvu-dock-btn.theme-dark { color: rgba(242,245,250,.92); background: rgba(34,38,48,.78); border-color: rgba(255,255,255,.14); }',
    '#mvu-dock-btn.theme-dark:hover { background: rgba(52,58,74,.92); border-color: rgba(96,165,250,.72); }',
    '#mvu-dock-btn.theme-light { color: rgba(24,28,36,.88); background: rgba(255,255,255,.82); border-color: rgba(0,0,0,.14); }',
    '#mvu-dock-btn.theme-light:hover { background: rgba(240,245,255,.95); border-color: rgba(37,99,235,.55); }',
    '#mvu-dock-btn.is-open { border-color: rgba(96,165,250,.9) !important; box-shadow: 0 0 10px rgba(59,130,246,.28); }',
    '#mvu-dock-btn.is-off .mvu-dot { background: #f7768e; }',
    '#mvu-dock-btn .mvu-dot { width: 7px; height: 7px; border-radius: 50%; background: #60a5fa; flex-shrink: 0; }',
    '#mvu-dock-panel {',
      ' position: fixed; pointer-events: auto; display: flex; flex-direction: column;',
      ' width: min(1160px, calc(100vw - 36px)); height: min(740px, calc(100vh - 96px));',
      ' background: rgba(15,20,31,.97); color: #eef2fa; border: 1px solid rgba(96,165,250,.32);',
      ' border-radius: 14px; backdrop-filter: blur(18px); box-shadow: 0 16px 48px rgba(0,0,0,.62); overflow: hidden;',
    '}',
    '#mvu-dock-panel.is-max { width: calc(100vw - 24px) !important; height: calc(100vh - 24px) !important; left: 12px !important; top: 12px !important; }',
    '#mvu-dock-panel.theme-light { background: rgba(252,253,255,.98); color: #1b202a; border-color: rgba(37,99,235,.28); }',
    '#mvu-dock-panel[hidden] { display: none; }',
    '#mvu-dock-head {',
      ' padding: 8px 12px; font-weight: 600; cursor: move; border-bottom: 1px solid rgba(128,128,128,.2);',
      ' display: flex; align-items: center; gap: 8px; user-select: none; background: rgba(19,25,38,.95); color: #eef2ff;',
    '}',
    '#mvu-dock-head .mvu-actions { margin-left: auto; display: flex; align-items: center; gap: 6px; }',
    '#mvu-dock-head button {',
      ' border: none; background: transparent; color: inherit; opacity: .78; cursor: pointer;',
      ' padding: 3px 7px; border-radius: 6px; font-size: 13px; line-height: 1;',
    '}',
    '#mvu-dock-head button:hover { opacity: 1; background: rgba(255,255,255,.14); }',
    '#mvu-dock-frame { width: 100%; flex: 1; border: none; background: #0c1018; }'
  ].join('');

  var style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  var root = document.createElement('div');
  root.id = ROOT_ID;
  root.innerHTML =
    '<button type="button" id="mvu-dock-btn" class="theme-dark" title="打开/收起 MVU 积木开发工坊">' +
      '<span class="mvu-dot"></span>' +
      '<span id="mvu-dock-label">🧱 MVU工坊</span>' +
    '</button>' +
    '<div id="mvu-dock-panel" class="theme-dark" hidden>' +
      '<div id="mvu-dock-head">' +
        '<span>🧱 MVU 积木开发工坊</span>' +
        '<span id="mvu-dock-sub" style="font-size:11px;font-weight:400;opacity:.68">点击左侧积木拼装变量 · 实时联动生成脚本与正则</span>' +
        '<div class="mvu-actions">' +
          '<button type="button" id="mvu-dock-max" title="切换全屏/常规尺寸">⛶</button>' +
          '<button type="button" id="mvu-dock-popout" title="在浏览器独立窗口打开">↗</button>' +
          '<button type="button" id="mvu-dock-reload" title="重载工坊页面">↻</button>' +
          '<button type="button" id="mvu-dock-close" title="收起">✕</button>' +
        '</div>' +
      '</div>' +
      '<iframe id="mvu-dock-frame" src="about:blank"></iframe>' +
    '</div>';
  document.body.appendChild(root);

  var btn = document.getElementById('mvu-dock-btn');
  var btnLabel = document.getElementById('mvu-dock-label');
  var panel = document.getElementById('mvu-dock-panel');
  var head = document.getElementById('mvu-dock-head');
  var frame = document.getElementById('mvu-dock-frame');
  var frameLoaded = false;
  var panelDragged = false;
  var panelMaximized = false;

  function detectTheme() {
    var html = document.documentElement;
    var isLight = html.classList.contains('light') ||
      html.getAttribute('data-theme') === 'light' ||
      (!html.classList.contains('dark') && getComputedStyle(document.body).backgroundColor.indexOf('255') !== -1);
    var cls = isLight ? 'theme-light' : 'theme-dark';
    var rm = isLight ? 'theme-dark' : 'theme-light';
    btn.classList.remove(rm); btn.classList.add(cls);
    panel.classList.remove(rm); panel.classList.add(cls);
  }

  function findRightAnchor() {
    // Prefer docking neatly to the left of #tpm-btn (Task Progress Monitor) if visible
    var tpmBtn = document.getElementById('tpm-btn');
    if (tpmBtn) {
      var tr = tpmBtn.getBoundingClientRect();
      if (tr.width > 0 && tr.height > 0) return tr;
    }
    var ctxBtn = document.querySelector('[data-testid="chat-context-usage-trigger"]');
    if (ctxBtn) {
      var cr = ctxBtn.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) return cr;
    }
    var modelBtn = document.querySelector('[data-testid="chat-model-select-trigger"]');
    if (modelBtn) {
      var mr = modelBtn.getBoundingClientRect();
      if (mr.width > 0 && mr.height > 0) return mr;
    }
    return null;
  }

  function positionAll() {
    detectTheme();
    var anchor = findRightAnchor();
    var btnW = btn.offsetWidth || 88;
    var btnH = btn.offsetHeight || 28;

    if (anchor) {
      var leftLimit = 260;
      var leftAnchor = document.querySelector('[data-testid="v4-workspace-hook-pending-trigger"]') ||
                       document.querySelector('[data-testid="chat-mode-select-trigger"]');
      if (leftAnchor) {
        var lr = leftAnchor.getBoundingClientRect();
        if (lr.width > 0) leftLimit = lr.right + 8;
      }
      var targetLeft = Math.max(leftLimit, anchor.left - btnW - 6);
      var targetTop = Math.round(anchor.top + (anchor.height - btnH) / 2);
      btn.style.left = Math.round(targetLeft) + 'px';
      btn.style.top = targetTop + 'px';
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
    } else {
      btn.style.left = 'auto';
      btn.style.top = 'auto';
      btn.style.right = '156px';
      btn.style.bottom = '18px';
    }

    if (!panel.hidden && !panelDragged && !panelMaximized) {
      var pw = Math.min(1160, window.innerWidth - 36);
      var ph = Math.min(740, window.innerHeight - 96);
      var pl = Math.max(18, Math.round((window.innerWidth - pw) / 2));
      var pt = Math.max(16, Math.round((window.innerHeight - ph - 48) / 2));
      panel.style.width = pw + 'px';
      panel.style.height = ph + 'px';
      panel.style.left = pl + 'px';
      panel.style.top = pt + 'px';
    }
  }

  var rafPending = false;
  function schedulePosition() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function() {
      rafPending = false;
      positionAll();
    });
  }

  function openPanel() {
    if (!frameLoaded) {
      frame.src = STUDIO_URL + (STUDIO_URL.indexOf('?') >= 0 ? '&' : '?') + 'embed=1';
      frameLoaded = true;
    }
    panel.hidden = false;
    btn.classList.add('is-open');
    panelDragged = false;
    positionAll();
  }

  function closePanel() {
    panel.hidden = true;
    btn.classList.remove('is-open');
  }

  btn.addEventListener('click', function() {
    if (panel.hidden) openPanel();
    else closePanel();
  });

  document.getElementById('mvu-dock-close').addEventListener('click', closePanel);
  document.getElementById('mvu-dock-max').addEventListener('click', function() {
    panelMaximized = !panelMaximized;
    panel.classList.toggle('is-max', panelMaximized);
    if (!panelMaximized) {
      panelDragged = false;
      positionAll();
    }
  });
  document.getElementById('mvu-dock-reload').addEventListener('click', function() {
    frame.src = STUDIO_URL + (STUDIO_URL.indexOf('?') >= 0 ? '&' : '?') + 'embed=1&t=' + Date.now();
    frameLoaded = true;
  });
  document.getElementById('mvu-dock-popout').addEventListener('click', function() {
    window.open(STUDIO_URL, '_blank');
  });

  function onKeyDown(ev) {
    if (ev.key === 'Escape' && !panel.hidden) {
      closePanel();
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // Listen for iframe requests (e.g., insert handoff prompt into ZCode composer & close overlay)
  function onMessage(ev) {
    var msg = ev && ev.data;
    if (!msg || typeof msg !== 'object' || !msg.__zcode_mvu_studio_action) return;
    var res = { ok: false, error: '未知操作' };
    if (msg.__zcode_mvu_studio_action === 'fill_composer') {
      res = fillComposerText(msg.text || '');
      if (res.ok && msg.closeAfter !== false) closePanel();
    }
    try {
      if (ev.source && typeof ev.source.postMessage === 'function') {
        ev.source.postMessage({ __zcode_mvu_studio_reply: true, reqId: msg.reqId, result: res }, '*');
      }
    } catch (e) {}
  }
  window.addEventListener('message', onMessage);

  // Drag header
  var dragging = false, sx = 0, sy = 0, origL = 0, origT = 0;
  head.addEventListener('mousedown', function(ev) {
    if (panelMaximized || (ev.target && ev.target.tagName === 'BUTTON')) return;
    var r = panel.getBoundingClientRect();
    dragging = true;
    panelDragged = true;
    sx = ev.clientX; sy = ev.clientY;
    origL = r.left; origT = r.top;
  });
  function onMove(ev) {
    if (!dragging) return;
    var nl = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, origL + ev.clientX - sx));
    var nt = Math.max(8, Math.min(window.innerHeight - 60, origT + ev.clientY - sy));
    panel.style.left = Math.round(nl) + 'px';
    panel.style.top = Math.round(nt) + 'px';
  }
  function onUp() { dragging = false; }
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  window.addEventListener('resize', schedulePosition);

  var mo = new MutationObserver(schedulePosition);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

  async function checkHealth() {
    if (document.hidden) return;
    try {
      var res = await fetch(API_ORIGIN + '/health', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      btn.classList.remove('is-off');
      btnLabel.textContent = '🧱 MVU工坊';
    } catch (e) {
      btn.classList.add('is-off');
      btnLabel.textContent = '🧱 工坊离线';
    }
  }

  positionAll();
  checkHealth();
  var healthTimer = setInterval(checkHealth, 5000);
  var posTimer = setInterval(schedulePosition, 800);

  window.__ZCODE_MVU_STUDIO_OPEN__ = openPanel;
  window.__ZCODE_MVU_STUDIO_CLOSE__ = closePanel;
  window.__ZCODE_MVU_STUDIO_CLEANUP__ = function() {
    clearInterval(healthTimer);
    clearInterval(posTimer);
    try { mo.disconnect(); } catch (e) {}
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    window.removeEventListener('resize', schedulePosition);
  };
})();`;
}

export function buildRemoveMvuDockWidgetScript() {
  return `(function(){
  if (window.__ZCODE_MVU_STUDIO_CLEANUP__) {
    try { window.__ZCODE_MVU_STUDIO_CLEANUP__(); } catch (e) {}
    delete window.__ZCODE_MVU_STUDIO_CLEANUP__;
  }
  delete window.__ZCODE_MVU_STUDIO_OPEN__;
  delete window.__ZCODE_MVU_STUDIO_CLOSE__;
  var r = document.getElementById(${JSON.stringify(MVU_WIDGET_ROOT_ID)});
  if (r) r.remove();
  var s = document.getElementById(${JSON.stringify(MVU_WIDGET_STYLE_ID)});
  if (s) s.remove();
})();`;
}
