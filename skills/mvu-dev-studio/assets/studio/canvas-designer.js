// Freeform Game-UI Canvas Designer module (LoL Rune Pages, Equipment Bars, Skill Trees, RPG Paper-Dolls)
import {
  CUSTOM_PANEL_TEMPLATES,
  INTERACTION_MODES,
  WIDGET_SHAPES,
  WIDGET_TYPES,
  autoBuildCustomPanelFromBlueprint,
  createDefaultWidget,
  normalizeCustomPanel,
  normalizePage,
} from '/lib/custom-panel.mjs';
import { collectFlatLeaves, normalizeTheme, prefixedKey } from '/lib/mvu-generator.mjs';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
function escAttr(s) {
  return esc(s).replace(/"/g, '&quot;');
}

function buildMockStatFromBlocks(blocks) {
  const obj = {};
  for (const b of blocks || []) {
    const key = prefixedKey(b);
    if (b.kind === 'group') {
      obj[key] = buildMockStatFromBlocks(b.children);
    } else if (b.kind === 'record' || b.kind === 'preaudit') {
      const sample = {};
      if (b.children?.length) {
        for (const c of b.children) sample[prefixedKey(c)] = c.defaultValue ?? '示例';
      }
      obj[key] = { [`示例${b.keyLabel || '项'}`]: Object.keys(sample).length ? sample : '示例值' };
    } else {
      obj[key] = b.defaultValue;
    }
  }
  return obj;
}

function getByDot(obj, dotPath) {
  if (!dotPath || !obj || typeof obj !== 'object') return undefined;
  return String(dotPath)
    .split('.')
    .filter(Boolean)
    .reduce((cur, k) => (cur == null ? undefined : cur[k]), obj);
}

function setByDot(obj, dotPath, val) {
  const segs = String(dotPath || '').split('.').filter(Boolean);
  if (!segs.length) return;
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    const k = segs[i];
    if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[segs[segs.length - 1]] = val;
}

export function createCanvasDesigner({
  state,
  compressImageToDataUrl,
  apiFetch,
  refreshAll,
  refreshLiveOnly,
  syncMetaInputsFromState,
  syncThemeInputsFromState,
  renderThemePresets,
  renderButtonShapePicker,
  showToast,
}) {
  let activePageIdx = 0;
  let selectedWidgetId = null;
  let playMode = false;
  let mockStat = null;

  function ensurePanel() {
    state.blueprint.customPanel = normalizeCustomPanel(state.blueprint.customPanel);
    const cp = state.blueprint.customPanel;
    if (cp.pages.length === 0) {
      cp.pages.push(normalizePage({ name: '主面板', icon: '🎮', widgets: [] }, 0));
    }
    if (activePageIdx >= cp.pages.length) activePageIdx = 0;
    return cp;
  }

  function currentPage() {
    const cp = ensurePanel();
    return cp.pages[activePageIdx];
  }

  function selectedWidget() {
    const pg = currentPage();
    return pg.widgets.find((w) => w.id === selectedWidgetId) || null;
  }

  function resetMockStat() {
    mockStat = buildMockStatFromBlocks(state.blueprint.blocks);
  }

  function showStageToast(stageEl, text) {
    if (!text) return;
    const old = stageEl.querySelector('.cp-toast');
    if (old) old.remove();
    const div = document.createElement('div');
    div.className = 'cp-toast';
    div.textContent = text;
    stageEl.appendChild(div);
    setTimeout(() => div.remove(), 1700);
  }

  function renderPalette() {
    const wrap = document.getElementById('cp-widget-palette');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const [type, info] of Object.entries(WIDGET_TYPES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cp-pal-btn';
      btn.dataset.widgetType = type;
      btn.innerHTML = `<span class="cp-pal-icon">${info.icon}</span><span><strong>${esc(info.label)}</strong><small>${esc(info.desc)}</small></span>`;
      btn.addEventListener('click', () => {
        const cp = ensurePanel();
        cp.enabled = true;
        const pg = currentPage();
        const offset = (pg.widgets.length % 6) * 4;
        const fresh = createDefaultWidget(type, { x: 8 + offset, y: 10 + offset });
        pg.widgets.push(fresh);
        selectedWidgetId = fresh.id;
        playMode = false;
        renderDesigner();
        refreshLiveOnly();
        showToast(`已在「${pg.name}」添加「${info.label}」`);
      });
      wrap.appendChild(btn);
    }
  }

  function renderTopControls() {
    const cp = ensurePanel();
    const chk = document.getElementById('cp-enable-toggle');
    if (chk) chk.checked = Boolean(cp.enabled);
    const wEl = document.getElementById('cp-canvas-w');
    const hEl = document.getElementById('cp-canvas-h');
    if (wEl) wEl.value = cp.canvasWidth;
    if (hEl) hEl.value = cp.canvasHeight;

    const modeBtn = document.getElementById('btn-cp-play-mode');
    if (modeBtn) {
      modeBtn.textContent = playMode ? '✏️ 切回拖拽排版模式' : '🎮 试玩交互模式（点击测写回）';
      modeBtn.classList.toggle('btn-primary', playMode);
      modeBtn.classList.toggle('btn-secondary', !playMode);
    }

    const pg = currentPage();
    const pgName = document.getElementById('cp-page-name');
    const pgIcon = document.getElementById('cp-page-icon');
    const pgDim = document.getElementById('cp-page-bg-dim');
    if (pgName) pgName.value = pg.name;
    if (pgIcon) pgIcon.value = pg.icon;
    if (pgDim) pgDim.value = pg.bgDim;
  }

  function renderPageTabs() {
    const cp = ensurePanel();
    const wrap = document.getElementById('cp-page-tabs');
    if (!wrap) return;
    wrap.innerHTML = '';
    cp.pages.forEach((pg, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'subtab' + (idx === activePageIdx ? ' active' : '');
      btn.textContent = `${pg.icon || '📌'} ${pg.name} (${pg.widgets.length})`;
      btn.addEventListener('click', () => {
        activePageIdx = idx;
        selectedWidgetId = null;
        renderDesigner();
      });
      wrap.appendChild(btn);
    });
  }

  function openPlayPicker(stageEl, w, curVal) {
    const old = stageEl.querySelector('.cp-picker-pop');
    if (old) old.remove();
    const pop = document.createElement('div');
    pop.className = 'cp-picker-pop';
    pop.innerHTML = `<div class="cp-picker-head"><span>试玩选择 · ${esc(w.label || w.bindPath)}</span><button type="button" class="btn btn-xs cp-pop-close">✕</button></div><div class="cp-picker-grid"></div>`;
    pop.querySelector('.cp-pop-close').addEventListener('click', () => pop.remove());
    const grid = pop.querySelector('.cp-picker-grid');
    for (const opt of w.action?.options || []) {
      const ob = document.createElement('button');
      ob.type = 'button';
      ob.className = 'cp-picker-opt' + (String(curVal) === String(opt) ? ' selected' : '');
      const iconSrc = w.optionIcons?.[opt];
      ob.innerHTML = `${iconSrc ? `<img src="${escAttr(iconSrc)}" alt="" />` : ''}<span>${esc(opt)}</span>`;
      ob.addEventListener('click', () => {
        pop.remove();
        executePlayWrite(stageEl, w, opt);
      });
      grid.appendChild(ob);
    }
    stageEl.appendChild(pop);
  }

  function executePlayWrite(stageEl, w, nextVal) {
    if (!mockStat) resetMockStat();
    if (w.action?.costPath && w.action?.costDelta) {
      const curCost = Number(getByDot(mockStat, w.action.costPath));
      if (w.action.costDelta < 0 && (!Number.isFinite(curCost) || curCost + w.action.costDelta < 0)) {
        showStageToast(stageEl, '试玩提示：点数/资源不足！');
        return;
      }
      setByDot(mockStat, w.action.costPath, (Number.isFinite(curCost) ? curCost : 0) + w.action.costDelta);
    }
    if (w.bindPath) {
      setByDot(mockStat, w.bindPath, nextVal);
    }
    renderStage();
    const freshStage = document.getElementById('cp-canvas-stage');
    if (freshStage) {
      showStageToast(freshStage, w.action?.toastText || `已模拟写回：${w.bindPath} = ${nextVal}`);
    }
  }

  function renderStage() {
    const cp = ensurePanel();
    const pg = currentPage();
    const stage = document.getElementById('cp-canvas-stage');
    if (!stage) return;
    if (!mockStat) resetMockStat();

    const th = normalizeTheme(state.blueprint.theme);
    stage.innerHTML = '';
    stage.style.aspectRatio = `${cp.canvasWidth} / ${cp.canvasHeight}`;
    stage.style.background = pg.bgColor || th.panelBg || '#091428';
    stage.style.borderColor = th.borderColor;
    stage.classList.toggle('is-play-mode', playMode);

    if (pg.bgImage) {
      const bg = document.createElement('div');
      bg.className = 'cp-stage-bg';
      bg.style.backgroundImage = `url(${JSON.stringify(pg.bgImage)})`;
      bg.style.filter = `blur(${pg.bgBlur || 0}px)`;
      stage.appendChild(bg);
      const dim = document.createElement('div');
      dim.className = 'cp-stage-dim';
      dim.style.background = `rgba(0,0,0,${((pg.bgDim || 0) / 100).toFixed(2)})`;
      stage.appendChild(dim);
    }

    stage.onclick = (e) => {
      if (e.target === stage && !playMode) {
        selectedWidgetId = null;
        renderStage();
        renderInspector();
      }
    };

    const sorted = pg.widgets.slice().sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
    for (const w of sorted) {
      const el = document.createElement('div');
      el.className = 'cp-canvas-item' + (!playMode && w.id === selectedWidgetId ? ' selected' : '');
      el.dataset.widgetId = w.id;
      el.style.cssText = [
        `left:${w.x}%`,
        `top:${w.y}%`,
        `width:${w.w}%`,
        `height:${w.h}%`,
        `z-index:${w.zIndex || 5}`,
        `background:${w.bgColor}`,
        `border:1px solid ${w.borderColor}`,
        `color:${w.textColor}`,
        `font-size:${w.fontSize}px`,
        `opacity:${(w.opacity ?? 100) / 100}`,
        WIDGET_SHAPES[w.shape]?.css || '',
      ].join(';');

      const rawVal = w.bindPath ? getByDot(mockStat, w.bindPath) : undefined;
      const isPending = rawVal === -1 || rawVal === '' || rawVal == null;
      const displayVal = isPending ? (w.staticText || w.emptyText || '待确定') : String(rawVal);

      if (w.type === 'box') {
        el.style.justifyContent = 'flex-start';
        el.style.alignItems = 'flex-start';
        el.style.padding = '6px 9px';
        el.innerHTML = `<div class="cp-w-label">${esc(w.label)}</div>`;
      } else if (w.type === 'image') {
        const imgSrc = w.optionIcons?.[displayVal] || w.image;
        el.innerHTML = imgSrc
          ? `<img class="cp-w-img" src="${escAttr(imgSrc)}" style="object-fit:${escAttr(w.imageFit)}" alt="" />`
          : `<div class="cp-w-label">🖼️ ${esc(w.label || '图片位')}</div>`;
      } else if (w.type === 'bar') {
        const num = Number(rawVal);
        const safe = Number.isFinite(num) && rawVal !== -1 ? num : w.min;
        const pct = w.max > w.min ? Math.max(0, Math.min(100, ((safe - w.min) / (w.max - w.min)) * 100)) : 0;
        if (w.barStyle === 'ring') {
          el.style.background = 'transparent';
          el.style.border = !playMode ? '1px dashed rgba(148,163,184,0.35)' : 'none';
          el.innerHTML = `<div class="cp-ring-circle" style="width:min(86%,92px);aspect-ratio:1/1;border-radius:50%;display:grid;place-items:center;background:conic-gradient(${escAttr(w.accentColor)} ${pct.toFixed(1)}%, rgba(128,128,128,0.22) 0)"><div style="width:76%;height:76%;border-radius:50%;background:${escAttr(th.panelBg)};display:flex;flex-direction:column;align-items:center;justify-content:center;"><span class="cp-w-label">${esc(w.label)}</span><strong>${esc(isPending ? '待确定' : String(safe))}</strong></div></div>`;
        } else {
          el.style.alignItems = 'stretch';
          el.style.padding = '4px 8px';
          el.innerHTML = `<div style="display:flex;justify-content:space-between;width:100%;font-size:11px"><span>${esc(w.label)}</span><span>${esc(isPending ? '待确定' : `${safe} / ${w.max}`)}</span></div><div style="width:100%;height:7px;border-radius:999px;background:rgba(128,128,128,0.25);overflow:hidden;margin-top:3px"><div style="height:100%;width:${pct.toFixed(1)}%;background:linear-gradient(90deg,${escAttr(w.accentColor)},${escAttr(w.accentColor2)})"></div></div>`;
        }
      } else if (w.type === 'list') {
        el.style.justifyContent = 'flex-start';
        el.style.alignItems = 'stretch';
        el.style.padding = '6px 8px';
        const rec = rawVal && typeof rawVal === 'object' ? rawVal : {};
        const keys = Object.keys(rec);
        el.innerHTML = `<div class="cp-w-val" style="font-size:12px;margin-bottom:4px">📦 ${esc(w.label)}</div><div style="font-size:11px;opacity:.8;overflow:auto">${keys.length ? keys.map((k) => `<div style="padding:2px 5px;margin-bottom:3px;border-radius:5px;background:rgba(255,255,255,0.06)">${esc(k)}</div>`).join('') : esc(w.emptyText || '暂无记录')}</div>`;
      } else if (w.type === 'text') {
        el.style.alignItems = w.align === 'left' ? 'flex-start' : w.align === 'right' ? 'flex-end' : 'center';
        el.style.padding = '4px 8px';
        const txt = w.bindPath ? `${w.prefix || ''}${displayVal}${w.suffix || ''}` : w.staticText || w.label;
        el.innerHTML = `<div class="cp-w-val">${esc(txt)}</div>`;
      } else if (w.type === 'button') {
        el.innerHTML = `${w.image ? `<img class="cp-w-img" src="${escAttr(w.image)}" style="object-fit:${escAttr(w.imageFit)}" alt="" />` : ''}<div class="cp-w-overlay"><strong>${esc(w.label)}</strong></div>`;
      } else {
        // slot
        const slotImg = w.optionIcons?.[displayVal] || w.image;
        el.innerHTML = `${slotImg ? `<img class="cp-w-img" src="${escAttr(slotImg)}" style="object-fit:${escAttr(w.imageFit)}" alt="" />` : ''}<div class="cp-w-overlay" style="${slotImg ? 'background:rgba(0,0,0,0.58)' : ''}">${w.label ? `<div class="cp-w-label">${esc(w.label)}</div>` : ''}<div class="cp-w-val">${esc(displayVal)}</div></div>`;
      }

      if (playMode) {
        const mode = w.action?.mode || 'none';
        if (mode !== 'none' && w.bindPath) {
          el.classList.add('is-play-clickable');
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (mode === 'pick_modal' && w.action.options?.length) {
              openPlayPicker(stage, w, rawVal);
            } else if (mode === 'cycle_options' && w.action.options?.length) {
              const i = w.action.options.indexOf(String(rawVal));
              const next = w.action.options[(i + 1) % w.action.options.length];
              executePlayWrite(stage, w, next);
            } else if (mode === 'delta') {
              const baseNum = Number.isFinite(Number(rawVal)) && rawVal !== -1 ? Number(rawVal) : 0;
              executePlayWrite(stage, w, baseNum + (Number(w.action.deltaValue) || 0));
            } else if (mode === 'set_value') {
              const sv = w.action.setValue;
              const parsed = sv !== '' && Number.isFinite(Number(sv)) ? Number(sv) : sv;
              executePlayWrite(stage, w, parsed);
            } else if (mode === 'toggle_bool') {
              executePlayWrite(stage, w, !Boolean(rawVal));
            }
          });
        }
      } else {
        // Edit mode: drag to move + corner handle to resize
        const handle = document.createElement('div');
        handle.className = 'cp-resize-handle';
        handle.title = '拖动缩放大小';
        el.appendChild(handle);

        el.addEventListener('mousedown', (ev) => {
          ev.stopPropagation();
          selectedWidgetId = w.id;
          stage.querySelectorAll('.cp-canvas-item').forEach((n) => n.classList.toggle('selected', n.dataset.widgetId === w.id));
          renderInspector();

          const stageRect = stage.getBoundingClientRect();
          const isResize = ev.target === handle;
          const sx = ev.clientX;
          const sy = ev.clientY;
          const orig = { x: w.x, y: w.y, w: w.w, h: w.h };

          const onMove = (mv) => {
            const dxPct = ((mv.clientX - sx) / Math.max(1, stageRect.width)) * 100;
            const dyPct = ((mv.clientY - sy) / Math.max(1, stageRect.height)) * 100;
            if (isResize) {
              w.w = Math.round(Math.max(4, Math.min(100 - w.x, orig.w + dxPct)) * 2) / 2;
              w.h = Math.round(Math.max(4, Math.min(100 - w.y, orig.h + dyPct)) * 2) / 2;
              el.style.width = `${w.w}%`;
              el.style.height = `${w.h}%`;
            } else {
              w.x = Math.round(Math.max(0, Math.min(100 - w.w, orig.x + dxPct)) * 2) / 2;
              w.y = Math.round(Math.max(0, Math.min(100 - w.h, orig.y + dyPct)) * 2) / 2;
              el.style.left = `${w.x}%`;
              el.style.top = `${w.y}%`;
            }
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            renderInspector();
            refreshLiveOnly();
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }

      stage.appendChild(el);
    }
  }

  function renderInspector() {
    const wrap = document.getElementById('cp-widget-inspector');
    if (!wrap) return;
    const w = selectedWidget();
    if (!w) {
      wrap.innerHTML = `<div class="hint" style="padding:16px 8px;text-align:center">点击画布里的任意槽位/按钮/图片即可调整位置、形状、上传透明图片、绑定 MVU 变量和点击写回交互。</div>`;
      return;
    }

    const leaves = collectFlatLeaves(state.blueprint.blocks);
    const pathOptions = leaves
      .map((l) => `<option value="${escAttr(l.dotPath)}" ${l.dotPath === w.bindPath ? 'selected' : ''}>${esc(l.dotPath)}${l.isCollection ? ' [动态列表]' : ''}</option>`)
      .join('');
    const customBindOpt = w.bindPath && !leaves.some((l) => l.dotPath === w.bindPath)
      ? `<option value="${escAttr(w.bindPath)}" selected>${esc(w.bindPath)}</option>`
      : '';

    const numLeaves = leaves.filter((l) => !l.isCollection && l.block.kind === 'number');
    const costOptions = numLeaves
      .map((l) => `<option value="${escAttr(l.dotPath)}" ${l.dotPath === w.action?.costPath ? 'selected' : ''}>${esc(l.dotPath)}</option>`)
      .join('');

    const shapeOpts = Object.entries(WIDGET_SHAPES)
      .map(([k, info]) => `<option value="${k}" ${w.shape === k ? 'selected' : ''}>${esc(info.label)}</option>`)
      .join('');
    const actionOpts = Object.entries(INTERACTION_MODES)
      .map(([k, info]) => `<option value="${k}" ${w.action?.mode === k ? 'selected' : ''}>${esc(info.label)}</option>`)
      .join('');

    const optionIconsHtml =
      w.action?.options?.length > 0 && (w.type === 'slot' || w.type === 'image')
        ? `<div class="cp-opt-icons">
            <div class="hint" style="margin-bottom:4px">按值自动切图（如点选不同符文/装备自动换对应图标）：</div>
            ${w.action.options
              .map(
                (opt) => `<div class="cp-opt-icon-row">
                  <span>${esc(opt)}</span>
                  <div class="canvas-actions">
                    ${w.optionIcons?.[opt] ? '<span class="flag-chip">已有图</span>' : ''}
                    <button type="button" class="btn btn-xs cp-opt-upload" data-opt="${escAttr(opt)}">传图标</button>
                    ${w.optionIcons?.[opt] ? `<button type="button" class="btn btn-xs btn-danger cp-opt-clear" data-opt="${escAttr(opt)}">删</button>` : ''}
                  </div>
                </div>`,
              )
              .join('')}
          </div>`
        : '';

    wrap.innerHTML = `
      <div class="cp-ins-head">
        <strong>${WIDGET_TYPES[w.type]?.icon || '⬡'} ${esc(w.label || WIDGET_TYPES[w.type]?.label)}</strong>
        <div class="canvas-actions">
          <button id="btn-cp-dup" class="btn btn-xs" type="button">复制</button>
          <button id="btn-cp-del" class="btn btn-danger btn-xs" type="button">删除</button>
        </div>
      </div>

      <div class="cp-ins-grid">
        <label class="field"><span>显示标题/标签</span><input id="cpw-label" type="text" value="${escAttr(w.label)}" /></label>
        <label class="field"><span>形状</span><select id="cpw-shape">${shapeOpts}</select></label>

        <label class="field span-2">
          <span>绑定 MVU 变量路径（改写或展示哪个变量）</span>
          <select id="cpw-bind">
            <option value="">（不绑定，纯装饰/静态文本）</option>
            ${customBindOpt}${pathOptions}
          </select>
        </label>

        <div class="cp-xy-row span-2">
          <label class="field"><span>X%</span><input id="cpw-x" type="number" step="0.5" min="0" max="96" value="${w.x}" /></label>
          <label class="field"><span>Y%</span><input id="cpw-y" type="number" step="0.5" min="0" max="96" value="${w.y}" /></label>
          <label class="field"><span>宽%</span><input id="cpw-w" type="number" step="0.5" min="4" max="100" value="${w.w}" /></label>
          <label class="field"><span>高%</span><input id="cpw-h" type="number" step="0.5" min="4" max="100" value="${w.h}" /></label>
          <label class="field"><span>层级</span><input id="cpw-z" type="number" min="0" max="50" value="${w.zIndex}" /></label>
        </div>

        <div class="img-picker-actions span-2">
          <input id="cpw-img-file" type="file" accept="image/*" class="hidden" />
          <button id="btn-cpw-img-upload" class="btn btn-primary btn-xs" type="button">🖼️ 上传组件图标/立绘（保留透明底）</button>
          <button id="btn-cpw-img-cover" class="btn btn-secondary btn-xs" type="button">🎴 用卡封面</button>
          ${w.image ? '<button id="btn-cpw-img-clear" class="btn btn-danger btn-xs" type="button">清图</button>' : ''}
        </div>
        <label class="field span-2"><span>或图标外链 URL</span><input id="cpw-img-url" type="text" value="${escAttr(w.image.startsWith('data:') ? '' : w.image)}" placeholder="https://..." /></label>

        ${w.type === 'bar' ? `
          <label class="field"><span>进度样式</span><select id="cpw-bar-style"><option value="horizontal" ${w.barStyle === 'horizontal' ? 'selected' : ''}>横向进度条</option><option value="ring" ${w.barStyle === 'ring' ? 'selected' : ''}>圆形能量环</option></select></label>
          <label class="field"><span>范围 (最小 / 最大)</span><div style="display:flex;gap:4px"><input id="cpw-min" type="number" value="${w.min}" /><input id="cpw-max" type="number" value="${w.max}" /></div></label>
        ` : ''}

        ${w.type === 'text' ? `
          <label class="field"><span>前缀文字</span><input id="cpw-prefix" type="text" value="${escAttr(w.prefix)}" placeholder="如 LV. / 💰 " /></label>
          <label class="field"><span>后缀文字</span><input id="cpw-suffix" type="text" value="${escAttr(w.suffix)}" placeholder="如 G / %" /></label>
          <label class="field span-2"><span>静态文本（未绑定变量时显示）</span><input id="cpw-static" type="text" value="${escAttr(w.staticText)}" /></label>
        ` : ''}

        <div class="divider span-2" style="margin:4px 0"></div>
        <label class="field span-2">
          <span>⚡ 点击交互行为（写回 MVU 后端）</span>
          <select id="cpw-action-mode">${actionOpts}</select>
        </label>

        ${w.action.mode === 'pick_modal' || w.action.mode === 'cycle_options' ? `
          <label class="field span-2">
            <span>可选列表（逗号分隔，自动作为符文/装备候选）</span>
            <input id="cpw-options" type="text" value="${escAttr((w.action.options || []).join(', '))}" placeholder="例如：征服者, 致命节奏, 电刑" />
          </label>
          <div class="span-2">${optionIconsHtml}</div>
        ` : ''}

        ${w.action.mode === 'delta' ? `
          <label class="field"><span>每次点击增减量</span><input id="cpw-delta" type="number" value="${w.action.deltaValue}" /></label>
          <label class="field"><span>同时扣除资源路径（可选）</span><select id="cpw-cost-path"><option value="">无消耗</option>${costOptions}</select></label>
          <label class="field"><span>资源变化（如 -1）</span><input id="cpw-cost-delta" type="number" value="${w.action.costDelta}" /></label>
          <label class="field"><span>操作提示字</span><input id="cpw-toast" type="text" value="${escAttr(w.action.toastText)}" placeholder="如 升级成功！" /></label>
        ` : ''}

        ${w.action.mode === 'set_value' ? `
          <label class="field"><span>点击设为目标值</span><input id="cpw-setval" type="text" value="${escAttr(w.action.setValue)}" /></label>
          <label class="field"><span>操作提示字</span><input id="cpw-toast" type="text" value="${escAttr(w.action.toastText)}" /></label>
        ` : ''}

        <div class="divider span-2" style="margin:4px 0"></div>
        <label class="field"><span>背景色</span><input id="cpw-bg" type="text" value="${escAttr(w.bgColor)}" /></label>
        <label class="field"><span>边框色</span><input id="cpw-border" type="text" value="${escAttr(w.borderColor)}" /></label>
        <label class="field"><span>文字色</span><input id="cpw-textc" type="text" value="${escAttr(w.textColor)}" /></label>
        <label class="field"><span>字号 (px)</span><input id="cpw-fs" type="number" min="9" max="32" value="${w.fontSize}" /></label>
      </div>
    `;

    // Wire inspector events
    const on = (id, fn, evt = 'input') => {
      const node = document.getElementById(id);
      if (node) node.addEventListener(evt, fn);
    };
    const update = () => {
      renderStage();
      refreshLiveOnly();
    };

    on('cpw-label', (e) => { w.label = e.target.value; update(); });
    on('cpw-shape', (e) => { w.shape = e.target.value; update(); }, 'change');
    on('cpw-bind', (e) => {
      w.bindPath = e.target.value;
      // If bound to an enum block and options are empty, auto-fill options!
      const match = leaves.find((l) => l.dotPath === w.bindPath);
      if (match?.block?.kind === 'enum' && match.block.options?.length && (!w.action.options || !w.action.options.length)) {
        w.action.options = [...match.block.options];
        if (w.type === 'slot' && w.action.mode === 'none') w.action.mode = 'pick_modal';
      }
      renderInspector();
      update();
    }, 'change');

    on('cpw-x', (e) => { w.x = Number(e.target.value) || 0; update(); });
    on('cpw-y', (e) => { w.y = Number(e.target.value) || 0; update(); });
    on('cpw-w', (e) => { w.w = Math.max(4, Number(e.target.value) || 10); update(); });
    on('cpw-h', (e) => { w.h = Math.max(4, Number(e.target.value) || 10); update(); });
    on('cpw-z', (e) => { w.zIndex = Number(e.target.value) || 1; update(); });

    on('cpw-bar-style', (e) => { w.barStyle = e.target.value; update(); }, 'change');
    on('cpw-min', (e) => { w.min = Number(e.target.value) || 0; update(); });
    on('cpw-max', (e) => { w.max = Number(e.target.value) || 100; update(); });
    on('cpw-prefix', (e) => { w.prefix = e.target.value; update(); });
    on('cpw-suffix', (e) => { w.suffix = e.target.value; update(); });
    on('cpw-static', (e) => { w.staticText = e.target.value; update(); });

    on('cpw-action-mode', (e) => { w.action.mode = e.target.value; renderInspector(); update(); }, 'change');
    on('cpw-options', (e) => {
      w.action.options = e.target.value.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
      renderInspector();
      update();
    }, 'change');
    on('cpw-delta', (e) => { w.action.deltaValue = Number(e.target.value) || 0; update(); });
    on('cpw-cost-path', (e) => { w.action.costPath = e.target.value; update(); }, 'change');
    on('cpw-cost-delta', (e) => { w.action.costDelta = Number(e.target.value) || 0; update(); });
    on('cpw-setval', (e) => { w.action.setValue = e.target.value; update(); });
    on('cpw-toast', (e) => { w.action.toastText = e.target.value; update(); });

    on('cpw-bg', (e) => { w.bgColor = e.target.value; update(); });
    on('cpw-border', (e) => { w.borderColor = e.target.value; update(); });
    on('cpw-textc', (e) => { w.textColor = e.target.value; update(); });
    on('cpw-fs', (e) => { w.fontSize = Number(e.target.value) || 12; update(); });

    on('cpw-img-url', (e) => { w.image = e.target.value.trim(); renderInspector(); update(); }, 'change');
    on('btn-cpw-img-upload', () => document.getElementById('cpw-img-file').click(), 'click');
    on('cpw-img-file', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        w.image = await compressImageToDataUrl(f, { maxWidth: 320, maxHeight: 320, quality: 0.86, preserveAlpha: true });
        renderInspector();
        update();
        showToast('已导入组件图标/立绘！');
      } catch (err) {
        showToast('图片处理失败：' + err.message);
      }
      e.target.value = '';
    }, 'change');
    on('btn-cpw-img-cover', async () => {
      if (!state.importedCardId) { showToast('请先在顶部导入一张 PNG 角色卡'); return; }
      try {
        const res = await apiFetch(`/api/cards/cover?cardId=${encodeURIComponent(state.importedCardId)}`);
        w.image = await compressImageToDataUrl(res.dataUrl, { maxWidth: 360, maxHeight: 480, quality: 0.85, preserveAlpha: true });
        renderInspector();
        update();
        showToast('已将角色卡封面设为组件图片！');
      } catch (err) {
        showToast('读取封面失败：' + err.message);
      }
    }, 'click');
    on('btn-cpw-img-clear', () => { w.image = ''; renderInspector(); update(); }, 'click');

    // Per-option dynamic icon upload (e.g. Rune icon per option!)
    wrap.querySelectorAll('.cp-opt-upload').forEach((btn) => {
      btn.addEventListener('click', () => {
        const optName = btn.dataset.opt;
        const hiddenInp = document.createElement('input');
        hiddenInp.type = 'file';
        hiddenInp.accept = 'image/*';
        hiddenInp.onchange = async (ev) => {
          const f = ev.target.files?.[0];
          if (!f) return;
          try {
            w.optionIcons = w.optionIcons || {};
            w.optionIcons[optName] = await compressImageToDataUrl(f, { maxWidth: 160, maxHeight: 160, quality: 0.86, preserveAlpha: true });
            renderInspector();
            update();
            showToast(`已为「${optName}」绑定专属图标！`);
          } catch (err) {
            showToast('图标处理失败：' + err.message);
          }
        };
        hiddenInp.click();
      });
    });
    wrap.querySelectorAll('.cp-opt-clear').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (w.optionIcons) delete w.optionIcons[btn.dataset.opt];
        renderInspector();
        update();
      });
    });

    on('btn-cp-dup', () => {
      const pg = currentPage();
      const copy = structuredClone(w);
      copy.id = `w_${Math.random().toString(36).slice(2, 9)}`;
      copy.x = Math.min(90, copy.x + 3);
      copy.y = Math.min(90, copy.y + 3);
      pg.widgets.push(copy);
      selectedWidgetId = copy.id;
      renderDesigner();
      refreshLiveOnly();
    }, 'click');

    on('btn-cp-del', () => {
      const pg = currentPage();
      const idx = pg.widgets.findIndex((x) => x.id === w.id);
      if (idx >= 0) pg.widgets.splice(idx, 1);
      selectedWidgetId = null;
      renderDesigner();
      refreshLiveOnly();
    }, 'click');
  }

  function renderDesigner() {
    renderTopControls();
    renderPageTabs();
    renderStage();
    renderInspector();
  }

  function bindEvents() {
    renderPalette();

    const tplSel = document.getElementById('cp-template-select');
    if (tplSel) {
      tplSel.innerHTML = Object.entries(CUSTOM_PANEL_TEMPLATES)
        .map(([k, t]) => `<option value="${k}">${esc(t.label)}</option>`)
        .join('');
    }

    document.getElementById('btn-cp-load-template')?.addEventListener('click', () => {
      const key = document.getElementById('cp-template-select')?.value;
      const tpl = CUSTOM_PANEL_TEMPLATES[key];
      if (!tpl) return;
      state.blueprint.customPanel = structuredClone(tpl.panel);
      if (tpl.recommendedTheme) {
        state.blueprint.theme = normalizeTheme({ ...state.blueprint.theme, ...tpl.recommendedTheme });
      }
      const syncVars = document.getElementById('cp-sync-template-vars')?.checked;
      if (syncVars && tpl.recommendedBlocks) {
        state.blueprint.blocks = structuredClone(tpl.recommendedBlocks);
        state.blueprint.meta.projectName = key === 'lol_suite' ? '英雄联盟战术面板卡' : state.blueprint.meta.projectName;
      }
      activePageIdx = 0;
      selectedWidgetId = null;
      resetMockStat();
      syncMetaInputsFromState();
      syncThemeInputsFromState();
      renderThemePresets();
      renderButtonShapePicker();
      refreshAll();
      renderDesigner();
      showToast(`已载入游戏面板模板：${tpl.label.split('（')[0]}`);
    });

    document.getElementById('btn-cp-auto-from-blocks')?.addEventListener('click', () => {
      state.blueprint.customPanel = autoBuildCustomPanelFromBlueprint(state.blueprint);
      activePageIdx = 0;
      selectedWidgetId = null;
      resetMockStat();
      refreshLiveOnly();
      renderDesigner();
      showToast('已根据当前积木变量树自动排版生成自由画布！');
    });

    document.getElementById('cp-enable-toggle')?.addEventListener('change', (e) => {
      ensurePanel().enabled = Boolean(e.target.checked);
      refreshLiveOnly();
      showToast(e.target.checked ? '已启用自由画布面板（状态栏将按你的自定义排版渲染）' : '已切回自动列表状态栏');
    });

    document.getElementById('btn-cp-play-mode')?.addEventListener('click', () => {
      playMode = !playMode;
      if (playMode) resetMockStat();
      renderDesigner();
    });

    document.getElementById('cp-canvas-w')?.addEventListener('change', (e) => {
      ensurePanel().canvasWidth = Math.max(420, Math.min(960, Number(e.target.value) || 680));
      renderStage();
      refreshLiveOnly();
    });
    document.getElementById('cp-canvas-h')?.addEventListener('change', (e) => {
      ensurePanel().canvasHeight = Math.max(280, Math.min(760, Number(e.target.value) || 430));
      renderStage();
      refreshLiveOnly();
    });

    document.getElementById('btn-cp-add-page')?.addEventListener('click', () => {
      const cp = ensurePanel();
      cp.enabled = true;
      cp.pages.push(normalizePage({ name: `新页面${cp.pages.length + 1}`, icon: '✨', widgets: [] }, cp.pages.length));
      activePageIdx = cp.pages.length - 1;
      selectedWidgetId = null;
      renderDesigner();
      refreshLiveOnly();
    });

    document.getElementById('btn-cp-del-page')?.addEventListener('click', () => {
      const cp = ensurePanel();
      if (cp.pages.length <= 1) { showToast('至少保留 1 个页面'); return; }
      cp.pages.splice(activePageIdx, 1);
      activePageIdx = Math.max(0, activePageIdx - 1);
      selectedWidgetId = null;
      renderDesigner();
      refreshLiveOnly();
    });

    document.getElementById('cp-page-name')?.addEventListener('input', (e) => {
      currentPage().name = e.target.value;
      renderPageTabs();
      refreshLiveOnly();
    });
    document.getElementById('cp-page-icon')?.addEventListener('input', (e) => {
      currentPage().icon = e.target.value;
      renderPageTabs();
      refreshLiveOnly();
    });
    document.getElementById('cp-page-bg-dim')?.addEventListener('input', (e) => {
      currentPage().bgDim = Number(e.target.value) || 0;
      renderStage();
      refreshLiveOnly();
    });
    document.getElementById('btn-cp-page-bg-upload')?.addEventListener('click', () => {
      document.getElementById('cp-page-bg-file')?.click();
    });
    document.getElementById('cp-page-bg-file')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        currentPage().bgImage = await compressImageToDataUrl(f, { maxWidth: 960, maxHeight: 640, quality: 0.8 });
        renderStage();
        refreshLiveOnly();
        showToast('已设置本页独立背景图！');
      } catch (err) {
        showToast('处理背景图失败：' + err.message);
      }
      e.target.value = '';
    });
    document.getElementById('btn-cp-page-bg-clear')?.addEventListener('click', () => {
      currentPage().bgImage = '';
      renderStage();
      refreshLiveOnly();
    });
  }

  return {
    init: () => {
      bindEvents();
      resetMockStat();
      renderDesigner();
    },
    onBlueprintChanged: () => {
      resetMockStat();
      renderDesigner();
    },
    renderDesigner,
  };
}
