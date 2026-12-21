import {
  BLOCK_KINDS,
  BUTTON_POSITIONS,
  BUTTON_SHAPES,
  FONT_FAMILIES,
  PANEL_MODES,
  PRESET_BLUEPRINTS,
  THEME_PRESETS,
  collectFlatLeaves,
  createId,
  generateAllArtifacts,
  normalizeBlueprint,
  normalizeTheme,
  prefixedKey,
} from '/lib/mvu-generator.mjs';
import {
  SYMPTOM_QUESTIONS,
  auditOutputFormat,
  auditUpdateBlock,
  auditZodCode,
  diagnoseSymptoms,
} from '/lib/mvu-doctor.mjs';
import { WIDGET_SHAPES, buildSvgEdgePath } from '/lib/custom-panel.mjs';
import { createCanvasDesigner } from '/canvas-designer.js';

// =========================================================================
// Token & Session Persistence
// =========================================================================
const TOKEN_KEY = 'mvu_dev_studio_token';
const DRAFT_KEY = 'mvu_dev_studio_draft_v1';

function initToken() {
  const url = new URL(window.location.href);
  const fromQuery = url.searchParams.get('token');
  if (fromQuery) {
    sessionStorage.setItem(TOKEN_KEY, fromQuery);
    url.searchParams.delete('token');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    return fromQuery;
  }
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

const STUDIO_TOKEN = initToken();
const IS_EMBEDDED = new URLSearchParams(window.location.search).get('embed') === '1' || window.parent !== window;

function sendToZcodeHost(action, payload = {}) {
  return new Promise((resolve) => {
    if (window.parent === window) {
      resolve({ ok: false, error: '当前不在 ZCode 浮窗内' });
      return;
    }
    const reqId = createId('req');
    const timer = setTimeout(() => {
      window.removeEventListener('message', onReply);
      resolve({ ok: false, error: '主机未响应' });
    }, 2500);
    function onReply(ev) {
      const d = ev?.data;
      if (d && d.__zcode_mvu_studio_reply && d.reqId === reqId) {
        clearTimeout(timer);
        window.removeEventListener('message', onReply);
        resolve(d.result || { ok: false });
      }
    }
    window.addEventListener('message', onReply);
    window.parent.postMessage({ __zcode_mvu_studio_action: action, reqId, ...payload }, '*');
  });
}

async function apiFetch(endpoint, options = {}) {
  const headers = {
    'X-Studio-Token': STUDIO_TOKEN,
    ...(options.headers || {}),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(endpoint, { ...options, headers });
  const data = await res.json().catch(() => ({ ok: false, error: '无法解析响应' }));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

// =========================================================================
// Application State
// =========================================================================
function loadInitialBlueprint() {
  try {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved) return normalizeBlueprint(JSON.parse(saved));
  } catch {}
  return structuredClone(PRESET_BLUEPRINTS.rpg.blueprint);
}

const state = {
  blueprint: loadInitialBlueprint(),
  importedCardId: null,
  importedCardSummary: null,
  selectedBlockId: null,
  collapsedIds: new Set(),
  activeArtifact: 'zodSchemaJs',
  activeAdvPane: 'ejs',
  symptoms: {
    updateBlock: 'ok',
    varManager: 'not_checked',
    statusBar: 'ok',
    logState: 'none',
  },
  artifacts: null,
};

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state.blueprint));
  } catch {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

async function copyText(text, label = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label);
  }
}

// =========================================================================
// Tree Helpers for Block Programming
// =========================================================================
function makeDefaultBlock(kind) {
  if (kind === 'group') {
    return { id: createId('grp'), kind: 'group', name: '新分组', access: 'normal', rule: '', checkQuestion: '', showInStatusBar: true, children: [] };
  }
  if (kind === 'number') {
    return { id: createId('num'), kind: 'number', name: '新数值', access: 'normal', defaultValue: 50, min: 0, max: 100, integer: true, rule: '随剧情用delta增减', checkQuestion: '', showInStatusBar: true };
  }
  if (kind === 'enum') {
    return { id: createId('enm'), kind: 'enum', name: '新选项', access: 'normal', options: ['低', '中', '高'], defaultValue: '中', rule: '', checkQuestion: '', showInStatusBar: true };
  }
  if (kind === 'boolean') {
    return { id: createId('bol'), kind: 'boolean', name: '新开关', access: 'normal', defaultValue: false, rule: '', checkQuestion: '', showInStatusBar: true };
  }
  if (kind === 'record') {
    return {
      id: createId('rec'),
      kind: 'record',
      name: '新动态列表',
      access: 'normal',
      keyLabel: '条目名称',
      rule: '新增insert 移出remove 单项修改禁全表覆盖',
      checkQuestion: '',
      showInStatusBar: true,
      children: [
        { id: createId('txt'), kind: 'text', name: '描述', access: 'normal', defaultValue: '', rule: '', checkQuestion: '', showInStatusBar: true },
      ],
    };
  }
  if (kind === 'preaudit') {
    return {
      id: createId('pre'),
      kind: 'preaudit',
      name: '预审队列',
      access: 'normal',
      keyLabel: '待审项名称',
      targetPath: '/主角/物品栏',
      auditCriteria: '核对当前科技/材料/角色能力是否合理',
      rule: '前端直接写入 AI每轮必审：通过则insert至目标表并remove本项；驳回直接remove',
      checkQuestion: '',
      showInStatusBar: true,
      children: [
        { id: createId('enm'), kind: 'enum', name: '类别', access: 'normal', options: ['物品', '技能', '载具'], defaultValue: '物品', rule: '', checkQuestion: '', showInStatusBar: true },
        { id: createId('txt'), kind: 'text', name: '描述', access: 'normal', defaultValue: '', rule: '', checkQuestion: '', showInStatusBar: true },
        { id: createId('txt'), kind: 'text', name: '提交时间', access: 'normal', defaultValue: '', rule: '', checkQuestion: '', showInStatusBar: true },
      ],
    };
  }
  return { id: createId('txt'), kind: 'text', name: '新文字', access: 'normal', defaultValue: '待初始化', rule: '', checkQuestion: '', showInStatusBar: true };
}

function findBlockLocation(blocks, targetId, parent = null) {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.id === targetId) return { list: blocks, index: i, block: b, parent };
    if (b.children?.length) {
      const found = findBlockLocation(b.children, targetId, b);
      if (found) return found;
    }
  }
  return null;
}

function isDescendant(ancestorBlock, candidateId) {
  if (!ancestorBlock?.children) return false;
  for (const c of ancestorBlock.children) {
    if (c.id === candidateId || isDescendant(c, candidateId)) return true;
  }
  return false;
}

function addBlockToParent(kind, parentId = 'root') {
  const fresh = makeDefaultBlock(kind);
  if (parentId === 'root') {
    state.blueprint.blocks.push(fresh);
  } else {
    const loc = findBlockLocation(state.blueprint.blocks, parentId);
    if (loc && (loc.block.kind === 'group' || loc.block.kind === 'record' || loc.block.kind === 'preaudit')) {
      loc.block.children = loc.block.children || [];
      loc.block.children.push(fresh);
      state.collapsedIds.delete(parentId);
    } else {
      state.blueprint.blocks.push(fresh);
    }
  }
  state.selectedBlockId = fresh.id;
  refreshAll();
  showToast(`已添加「${BLOCK_KINDS[kind].label}」积木`);
}

function moveExistingBlock(blockId, targetParentId) {
  if (blockId === targetParentId) return;
  const src = findBlockLocation(state.blueprint.blocks, blockId);
  if (!src) return;
  if (targetParentId !== 'root' && isDescendant(src.block, targetParentId)) {
    showToast('不能把父积木拖进自己的子积木里');
    return;
  }
  const [removed] = src.list.splice(src.index, 1);
  if (targetParentId === 'root') {
    state.blueprint.blocks.push(removed);
  } else {
    const dst = findBlockLocation(state.blueprint.blocks, targetParentId);
    if (dst && (dst.block.kind === 'group' || dst.block.kind === 'record' || dst.block.kind === 'preaudit')) {
      dst.block.children = dst.block.children || [];
      dst.block.children.push(removed);
      state.collapsedIds.delete(targetParentId);
    } else {
      state.blueprint.blocks.push(removed);
    }
  }
  refreshAll();
}

function countAllBlocks(blocks) {
  let n = 0;
  for (const b of blocks || []) {
    n += 1;
    if (b.children?.length) n += countAllBlocks(b.children);
  }
  return n;
}

// =========================================================================
// Render: Palette & Meta Controls
// =========================================================================
function renderPalette() {
  const container = document.getElementById('palette-list');
  container.innerHTML = '';
  for (const [kind, info] of Object.entries(BLOCK_KINDS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-block';
    btn.style.setProperty('--blk-color', info.color);
    btn.draggable = true;
    btn.dataset.paletteKind = kind;
    btn.innerHTML = `
      <span class="palette-block-pill">${info.badge}</span>
      <span>
        <span class="palette-block-title">＋ ${info.label}</span>
        <span class="palette-block-desc">${info.desc}</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      // If a container block is selected, add inside it; otherwise add to root
      const selLoc = state.selectedBlockId ? findBlockLocation(state.blueprint.blocks, state.selectedBlockId) : null;
      const targetParent =
        selLoc && (selLoc.block.kind === 'group' || selLoc.block.kind === 'record' || selLoc.block.kind === 'preaudit') && kind !== 'preaudit'
          ? selLoc.block.id
          : 'root';
      addBlockToParent(kind, targetParent);
    });
    btn.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-mvu-palette', kind);
      e.dataTransfer.effectAllowed = 'copy';
    });
    container.appendChild(btn);
  }
}

function syncMetaInputsFromState() {
  const m = state.blueprint.meta;
  document.getElementById('project-name-input').value = m.projectName;
  document.getElementById('meta-update-mode').value = m.updateMode;
  document.getElementById('meta-cdn').value = m.cdn;
  document.getElementById('meta-analysis-lang').value = m.analysisLang;
  document.getElementById('meta-analysis-words').value = m.analysisMaxWords;
  document.getElementById('meta-worldbook-name').value = m.worldbookName;
  document.getElementById('meta-miemie-mode').checked = Boolean(m.miemieMode);
  document.getElementById('meta-first-turn-init').checked = Boolean(m.useFirstTurnInit);
  document.getElementById('meta-disable-xml-status').checked = m.disableMiemieXmlStatus !== false;
  document.getElementById('meta-status-mount').value = m.statusMountMode || 'regex_iframe';
  document.getElementById('opt-hide-update-display').checked = m.hideUpdateBlockInDisplay;
  document.getElementById('opt-conflict-safe-regex').checked = m.useConflictSafeRegex;
  document.getElementById('opt-include-statusbar-regex').checked = m.includeStatusBarRegex;
  document.getElementById('opt-placeholder-depth').value = m.placeholderMaxDepth;
  document.getElementById('meta-target-card').value = m.targetCardPath;
  document.getElementById('meta-notes').value = m.notes;
}

// =========================================================================
// Render: Visual Block Canvas
// =========================================================================
function blockSummaryText(b) {
  if (b.kind === 'group') return `包含 ${b.children?.length || 0} 个子积木`;
  if (b.kind === 'record') return `键名:${b.keyLabel || '名称'} · ${b.children?.length || 0} 子字段`;
  if (b.kind === 'preaudit') return `审过入 ${b.targetPath}`;
  if (b.kind === 'number') {
    const rng = b.min !== null && b.max !== null ? `[${b.min}~${b.max}]` : '';
    return `初值 ${b.defaultValue} ${rng}`;
  }
  if (b.kind === 'enum') return `选项: ${(b.options || []).slice(0, 4).join('/')}`;
  if (b.kind === 'boolean') return `初值: ${b.defaultValue ? '是(true)' : '否(false)'}`;
  return `初值: ${b.defaultValue || '(空)'}`;
}

function wireDropZone(el, parentId) {
  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', (e) => {
    e.stopPropagation();
    el.classList.remove('drag-over');
  });
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('drag-over');
    const paletteKind = e.dataTransfer.getData('application/x-mvu-palette');
    if (paletteKind && BLOCK_KINDS[paletteKind]) {
      addBlockToParent(paletteKind, parentId);
      return;
    }
    const moveId = e.dataTransfer.getData('application/x-mvu-block-id');
    if (moveId) {
      moveExistingBlock(moveId, parentId);
    }
  });
}

function renderBlockNode(block, siblingList, idx) {
  const info = BLOCK_KINDS[block.kind] || BLOCK_KINDS.text;
  const isContainer = block.kind === 'group' || block.kind === 'record' || block.kind === 'preaudit';
  const isCollapsed = state.collapsedIds.has(block.id);

  const node = document.createElement('div');
  node.className = 'block-node' + (state.selectedBlockId === block.id ? ' selected' : '');
  node.style.setProperty('--blk-color', info.color);
  node.draggable = true;
  node.dataset.blockId = block.id;

  node.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    e.dataTransfer.setData('application/x-mvu-block-id', block.id);
    e.dataTransfer.effectAllowed = 'move';
  });

  const header = document.createElement('div');
  header.className = 'block-header';
  header.addEventListener('click', () => {
    state.selectedBlockId = block.id;
    renderCanvas();
    renderInspector();
  });

  const left = document.createElement('div');
  left.className = 'block-left';

  if (isContainer) {
    const tog = document.createElement('button');
    tog.type = 'button';
    tog.className = 'block-toggle';
    tog.textContent = isCollapsed ? '▶' : '▼';
    tog.title = isCollapsed ? '展开子积木' : '折叠子积木';
    tog.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isCollapsed) state.collapsedIds.delete(block.id);
      else state.collapsedIds.add(block.id);
      renderCanvas();
    });
    left.appendChild(tog);
  }

  const tag = document.createElement('span');
  tag.className = 'block-kind-tag';
  tag.textContent = info.badge;
  left.appendChild(tag);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'block-name';
  nameSpan.textContent = prefixedKey(block);
  left.appendChild(nameSpan);

  if (block.access === 'readonly') {
    const chip = document.createElement('span');
    chip.className = 'access-chip access-readonly';
    chip.textContent = '🔒只读';
    left.appendChild(chip);
  } else if (block.access === 'hidden') {
    const chip = document.createElement('span');
    chip.className = 'access-chip access-hidden';
    chip.textContent = '👻隐藏';
    left.appendChild(chip);
  }

  const sumSpan = document.createElement('span');
  sumSpan.className = 'block-summary';
  sumSpan.textContent = blockSummaryText(block);
  left.appendChild(sumSpan);

  const tools = document.createElement('div');
  tools.className = 'block-tools';

  const mkTool = (text, title, onClick, extraCls = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn ' + extraCls;
    b.textContent = text;
    b.title = title;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  if (idx > 0) {
    tools.appendChild(
      mkTool('↑', '上移', () => {
        [siblingList[idx - 1], siblingList[idx]] = [siblingList[idx], siblingList[idx - 1]];
        refreshAll();
      }),
    );
  }
  if (idx < siblingList.length - 1) {
    tools.appendChild(
      mkTool('↓', '下移', () => {
        [siblingList[idx + 1], siblingList[idx]] = [siblingList[idx], siblingList[idx + 1]];
        refreshAll();
      }),
    );
  }
  tools.appendChild(
    mkTool('✕', '删除积木', () => {
      siblingList.splice(idx, 1);
      if (state.selectedBlockId === block.id) state.selectedBlockId = null;
      refreshAll();
    }, 'del'),
  );

  header.appendChild(left);
  header.appendChild(tools);
  node.appendChild(header);

  if (isContainer && !isCollapsed) {
    const childWrap = document.createElement('div');
    childWrap.className = 'block-children';
    wireDropZone(childWrap, block.id);

    const children = block.children || [];
    children.forEach((c, cIdx) => {
      childWrap.appendChild(renderBlockNode(c, children, cIdx));
    });

    const addBar = document.createElement('div');
    addBar.className = 'child-add-bar';
    const allowedSubKinds =
      block.kind === 'group' ? ['text', 'number', 'enum', 'boolean', 'group', 'record'] : ['text', 'number', 'enum', 'boolean'];
    for (const k of allowedSubKinds) {
      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'mini-add-btn';
      mBtn.textContent = `＋${BLOCK_KINDS[k].badge}`;
      mBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        addBlockToParent(k, block.id);
      });
      addBar.appendChild(mBtn);
    }
    childWrap.appendChild(addBar);
    node.appendChild(childWrap);
  }

  return node;
}

function renderCanvas() {
  const canvas = document.getElementById('block-canvas');
  canvas.innerHTML = '';
  const blocks = state.blueprint.blocks;
  document.getElementById('block-stats').textContent = `${countAllBlocks(blocks)} 个积木`;

  if (!blocks.length) {
    const empty = document.createElement('div');
    empty.className = 'hint';
    empty.style.padding = '24px';
    empty.style.textAlign = 'center';
    empty.textContent = '画布还是空的！点击左侧彩色积木块，或点上方「载入模板」一键起手。';
    canvas.appendChild(empty);
  } else {
    blocks.forEach((b, idx) => {
      canvas.appendChild(renderBlockNode(b, blocks, idx));
    });
  }
}

// =========================================================================
// Render: Selected Block Inspector
// =========================================================================
function renderInspector() {
  const box = document.getElementById('block-inspector');
  const col = box.closest('.canvas-col');
  if (!state.selectedBlockId) {
    box.classList.add('hidden');
    col?.classList.remove('has-inspector');
    return;
  }
  const loc = findBlockLocation(state.blueprint.blocks, state.selectedBlockId);
  if (!loc) {
    box.classList.add('hidden');
    col?.classList.remove('has-inspector');
    return;
  }
  const b = loc.block;
  const info = BLOCK_KINDS[b.kind] || BLOCK_KINDS.text;
  box.classList.remove('hidden');
  col?.classList.add('has-inspector');

  let extraFields = '';
  if (b.kind === 'text') {
    extraFields = `
      <label class="field span-2">
        <span>默认初值（填入 initvar 与 Zod 兜底值）</span>
        <input id="ins-default" type="text" value="${escapeAttr(b.defaultValue)}" />
      </label>`;
  } else if (b.kind === 'number') {
    extraFields = `
      <label class="field">
        <span>初始数值（咩卡首轮待定可填 -1）</span>
        <input id="ins-default" type="number" value="${escapeAttr(b.defaultValue)}" />
      </label>
      <label class="field">
        <span>是否自动取整</span>
        <select id="ins-integer">
          <option value="true" ${b.integer ? 'selected' : ''}>是（Math.round）</option>
          <option value="false" ${!b.integer ? 'selected' : ''}>否（允许小数）</option>
        </select>
      </label>
      <label class="field">
        <span>最小值限制（留空不限）</span>
        <input id="ins-min" type="number" value="${b.min ?? ''}" placeholder="如 0" />
      </label>
      <label class="field">
        <span>最大值限制（留空不限，配好后状态栏自动出进度条）</span>
        <input id="ins-max" type="number" value="${b.max ?? ''}" placeholder="如 100" />
      </label>
      <label class="check-pill span-2">
        <input id="ins-pending" type="checkbox" ${b.pendingAllowed ? 'checked' : ''} />
        <span>🐑 允许 -1 表示「待确定」（Zod 钳制时放过 -1，其他越界照常钳制）</span>
      </label>`;
  } else if (b.kind === 'enum') {
    extraFields = `
      <label class="field span-2">
        <span>可选值列表（用逗号隔开，AI 只能从这里选）</span>
        <input id="ins-options" type="text" value="${escapeAttr((b.options || []).join(', '))}" />
      </label>
      <label class="field span-2">
        <span>默认选中项</span>
        <select id="ins-default">
          ${(b.options || []).map((o) => `<option value="${escapeAttr(o)}" ${o === b.defaultValue ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}
        </select>
      </label>`;
  } else if (b.kind === 'boolean') {
    extraFields = `
      <label class="field span-2">
        <span>默认开关状态</span>
        <select id="ins-default">
          <option value="false" ${!b.defaultValue ? 'selected' : ''}>否（false）</option>
          <option value="true" ${b.defaultValue ? 'selected' : ''}>是（true）</option>
        </select>
      </label>`;
  } else if (b.kind === 'record') {
    extraFields = `
      <label class="field span-2">
        <span>动态键名说明（例如：物品名称 / 人物姓名 / 任务标题）</span>
        <input id="ins-keylabel" type="text" value="${escapeAttr(b.keyLabel || '')}" />
      </label>`;
  } else if (b.kind === 'preaudit') {
    extraFields = `
      <label class="field">
        <span>待审键名（如：配方名称）</span>
        <input id="ins-keylabel" type="text" value="${escapeAttr(b.keyLabel || '')}" />
      </label>
      <label class="field">
        <span>审核通过后 insert 的正式路径</span>
        <input id="ins-targetpath" type="text" value="${escapeAttr(b.targetPath || '')}" placeholder="/主角/物品栏" />
      </label>
      <label class="field span-2">
        <span>AI 审核判定标准</span>
        <input id="ins-criteria" type="text" value="${escapeAttr(b.auditCriteria || '')}" />
      </label>`;
  }

  box.innerHTML = `
    <div class="inspector-head">
      <h3>正在编辑：${info.badge}积木「${escapeHtml(prefixedKey(b))}」</h3>
      <button id="btn-close-inspector" class="btn btn-xs" type="button">收起</button>
    </div>
    <div class="inspector-grid">
      <label class="field">
        <span>字段名称（不要写 {{user}} 宏）</span>
        <input id="ins-name" type="text" value="${escapeAttr(b.name)}" />
      </label>
      <label class="field">
        <span>AI 权限前缀</span>
        <select id="ins-access">
          <option value="normal" ${b.access === 'normal' ? 'selected' : ''}>普通（AI 可见可写）</option>
          <option value="readonly" ${b.access === 'readonly' ? 'selected' : ''}>只读 _ 前缀（AI 可见禁改）</option>
          <option value="hidden" ${b.access === 'hidden' ? 'selected' : ''}>隐藏 $ 前缀（AI 隐藏可写）</option>
        </select>
      </label>
      ${extraFields}
      <label class="field span-2">
        <span>什么时候变化？（自动生成电报体更新规则）</span>
        <input id="ins-rule" type="text" value="${escapeAttr(b.rule || '')}" placeholder="例如：战斗受伤用delta扣除 归零触发重伤" />
      </label>
      <label class="field span-2">
        <span>自定义 &lt;Analysis&gt; 诘问（可选，留空自动生成）</span>
        <input id="ins-question" type="text" value="${escapeAttr(b.checkQuestion || '')}" placeholder="例如：血量是否变化或归零触发惩罚？" />
      </label>
      <label class="check-pill span-2">
        <input id="ins-showbar" type="checkbox" ${b.showInStatusBar !== false ? 'checked' : ''} />
        <span>在动态状态栏中显示这个积木</span>
      </label>
    </div>
  `;

  document.getElementById('btn-close-inspector').addEventListener('click', () => {
    state.selectedBlockId = null;
    renderCanvas();
    renderInspector();
  });

  const bind = (id, handler, evt = 'input') => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, handler);
  };

  bind('ins-name', (e) => {
    b.name = e.target.value.trim() || '未命名';
    refreshLiveOnly();
  });
  bind(
    'ins-access',
    (e) => {
      b.access = e.target.value;
      refreshAll();
    },
    'change',
  );
  bind('ins-rule', (e) => {
    b.rule = e.target.value;
    refreshLiveOnly();
  });
  bind('ins-question', (e) => {
    b.checkQuestion = e.target.value;
    refreshLiveOnly();
  });
  bind(
    'ins-showbar',
    (e) => {
      b.showInStatusBar = e.target.checked;
      refreshLiveOnly();
    },
    'change',
  );

  if (b.kind === 'text') {
    bind('ins-default', (e) => {
      b.defaultValue = e.target.value;
      refreshLiveOnly();
    });
  } else if (b.kind === 'number') {
    bind('ins-default', (e) => {
      b.defaultValue = Number(e.target.value) || 0;
      refreshLiveOnly();
    });
    bind('ins-min', (e) => {
      b.min = e.target.value === '' ? null : Number(e.target.value);
      refreshLiveOnly();
    });
    bind('ins-max', (e) => {
      b.max = e.target.value === '' ? null : Number(e.target.value);
      refreshLiveOnly();
    });
    bind(
      'ins-integer',
      (e) => {
        b.integer = e.target.value === 'true';
        refreshLiveOnly();
      },
      'change',
    );
    bind(
      'ins-pending',
      (e) => {
        b.pendingAllowed = e.target.checked;
        refreshLiveOnly();
      },
      'change',
    );
  } else if (b.kind === 'enum') {
    bind('ins-options', (e) => {
      const opts = e.target.value
        .split(/[,，\n]/)
        .map((x) => x.trim())
        .filter(Boolean);
      b.options = opts.length ? opts : ['默认'];
      if (!b.options.includes(b.defaultValue)) b.defaultValue = b.options[0];
      refreshAll();
    }, 'change');
    bind(
      'ins-default',
      (e) => {
        b.defaultValue = e.target.value;
        refreshLiveOnly();
      },
      'change',
    );
  } else if (b.kind === 'boolean') {
    bind(
      'ins-default',
      (e) => {
        b.defaultValue = e.target.value === 'true';
        refreshLiveOnly();
      },
      'change',
    );
  } else if (b.kind === 'record') {
    bind('ins-keylabel', (e) => {
      b.keyLabel = e.target.value;
      refreshLiveOnly();
    });
  } else if (b.kind === 'preaudit') {
    bind('ins-keylabel', (e) => {
      b.keyLabel = e.target.value;
      refreshLiveOnly();
    });
    bind('ins-targetpath', (e) => {
      b.targetPath = e.target.value;
      refreshLiveOnly();
    });
    bind('ins-criteria', (e) => {
      b.auditCriteria = e.target.value;
      refreshLiveOnly();
    });
  }
}

// =========================================================================
// Render: Live Artifacts & Simulated Status Bar Preview
// =========================================================================
const ARTIFACT_TIPS = {
  zodSchemaJs: '粘贴位置：酒馆助手 → 角色脚本（MVU ZOD）。已内置 coerce + catch + prefault 兜底；启用咩卡待定后自动生成「范围()」放过 -1。',
  initvarYaml: '粘贴位置：角色绑定世界书 → 条目名必须含 [initvar]（如 [initvar]变量初始化勿开），且必须保持【常年关闭】，不包 stat_data 层！',
  outputFormatEntry: '粘贴位置：角色绑定世界书 → [mvu_update]变量输出格式（常驻开启 @D 0）。已自动塞入 valid_paths 白名单，并废除坑人的 80 词英文限制。',
  updateRulesEntry: '粘贴位置：角色绑定世界书 → [mvu_update]变量更新规则（常驻开启 @D 0，order 排在最末）。高信息密度电报体，咩卡模式自动补齐「首轮定值」条款。',
  floorStatusScriptJs: '🐑 咩卡推荐！粘贴位置：酒馆助手 → 角色脚本（变量状态栏）。直接挂载到 AI 回复正文底部，自动跳过 0 楼与 <opening> 开场白，-1 显示「待确定」，空列表自动隐藏，不用 iframe 零卡顿。',
  statusBarHtml: '粘贴位置：角色局部正则 → MVU状态栏（仅正则 iframe 模式需要）。注意：直接贴正则时请在首尾包上三个反引号 ```html ... ```。',
  statusPreview: '模拟预览：展示你拼出的积木用初始默认值渲染后的动态状态栏效果（真实入酒馆后会自动读取 stat_data 实时刷新）。',
  mvuLoaderJs: '粘贴位置：酒馆助手 → 角色脚本（名称建议 MVU）。如果状态栏出现空框但变量管理器有数据，请将左侧 CDN 切为 fastly。',
};

function hexToRgbaBrowser(hex, alpha = 1) {
  const s = String(hex || '').trim();
  const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return s || `rgba(24,29,41,${alpha})`;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

function compressImageToDataUrl(source, { maxWidth = 920, maxHeight = 640, quality = 0.82, preserveAlpha = false } = {}) {
  return new Promise((resolve, reject) => {
    const loadImg = (src) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(1, maxWidth / Math.max(1, width), maxHeight / Math.max(1, height));
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        // WebP preserves alpha with tiny size; fallback to PNG when alpha must be kept, otherwise JPEG
        let out = canvas.toDataURL('image/webp', quality);
        if (!out.startsWith('data:image/webp')) {
          out = preserveAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
        }
        resolve(out);
      };
      img.onerror = () => reject(new Error('无法解码图片文件'));
      img.src = src;
    };
    if (typeof source === 'string') {
      loadImg(source);
    } else {
      const reader = new FileReader();
      reader.onload = () => loadImg(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(source);
    }
  });
}

function renderStatusSimulation(container, blueprint) {
  container.innerHTML = '';
  const th = normalizeTheme(blueprint.theme);
  const fontFamily = FONT_FAMILIES[th.fontPreset] || FONT_FAMILIES.sans;
  const cardBgRgba = hexToRgbaBrowser(th.cardBg, th.cardOpacity / 100);
  const panelBgRgba = hexToRgbaBrowser(th.panelBg, th.bgImage ? 0.88 : 0.96);
  const dimOverlayRgba = hexToRgbaBrowser(th.panelBg, th.bgDim / 100);

  const panel = document.createElement('div');
  panel.style.position = 'relative';
  panel.style.overflow = 'hidden';
  panel.style.background = panelBgRgba;
  panel.style.border = `1px solid ${th.borderColor}`;
  panel.style.borderRadius = `${th.radius}px`;
  panel.style.padding = '12px';
  panel.style.color = th.textColor;
  panel.style.fontFamily = fontFamily;
  panel.style.boxShadow = '0 8px 24px rgba(0,0,0,0.32)';

  if (th.bgImage) {
    const bgLayer = document.createElement('div');
    bgLayer.style.position = 'absolute';
    bgLayer.style.inset = `-${th.bgBlur * 2}px`;
    bgLayer.style.backgroundImage = `url(${JSON.stringify(th.bgImage)})`;
    bgLayer.style.backgroundSize = th.bgFit;
    bgLayer.style.backgroundPosition = th.bgPosition;
    bgLayer.style.backgroundRepeat = 'no-repeat';
    bgLayer.style.filter = `blur(${th.bgBlur}px)`;
    bgLayer.style.pointerEvents = 'none';
    bgLayer.style.zIndex = '0';
    panel.appendChild(bgLayer);

    const dimLayer = document.createElement('div');
    dimLayer.style.position = 'absolute';
    dimLayer.style.inset = '0';
    dimLayer.style.background = dimOverlayRgba;
    dimLayer.style.pointerEvents = 'none';
    dimLayer.style.zIndex = '1';
    panel.appendChild(dimLayer);
  }

  const inner = document.createElement('div');
  inner.style.position = 'relative';
  inner.style.zIndex = '2';

  // Header
  const head = document.createElement('div');
  head.style.display = 'flex';
  head.style.alignItems = 'center';
  head.style.justifyContent = 'space-between';
  head.style.gap = '10px';
  head.style.paddingBottom = '8px';
  head.style.marginBottom = '10px';
  head.style.borderBottom = `1px solid ${th.borderColor}`;

  const headL = document.createElement('div');
  headL.style.display = 'flex';
  headL.style.alignItems = 'center';
  headL.style.gap = '9px';
  if (th.avatarImage) {
    const img = document.createElement('img');
    img.src = th.avatarImage;
    img.alt = '';
    img.style.width = `${th.avatarSize}px`;
    img.style.height = `${th.avatarSize}px`;
    img.style.borderRadius = `${Math.min(12, Math.max(6, Math.round(th.radius * 0.8)))}px`;
    img.style.objectFit = 'cover';
    img.style.border = `1.5px solid ${th.accent}`;
    headL.appendChild(img);
  }
  const titleWrap = document.createElement('div');
  const titleEl = document.createElement('div');
  titleEl.style.fontWeight = '700';
  titleEl.style.fontSize = '14px';
  titleEl.style.color = th.textColor;
  titleEl.textContent = `${blueprint.meta.projectName} · 状态栏`;
  titleWrap.appendChild(titleEl);
  if (th.headerSubtitle) {
    const subEl = document.createElement('div');
    subEl.style.fontSize = '11px';
    subEl.style.color = th.mutedColor;
    subEl.textContent = th.headerSubtitle;
    titleWrap.appendChild(subEl);
  }
  headL.appendChild(titleWrap);
  head.appendChild(headL);

  const badge = document.createElement('span');
  badge.style.fontSize = '11px';
  badge.style.color = th.accent;
  badge.style.border = `1px solid ${th.borderColor}`;
  badge.style.background = cardBgRgba;
  badge.style.padding = '2px 8px';
  badge.style.borderRadius = '999px';
  badge.textContent = blueprint.customPanel?.enabled
    ? '🎮 自由画布面板'
    : blueprint.meta.statusMountMode === 'script_floor'
      ? '🐑 楼底直挂预览'
      : 'iframe 预览';
  head.appendChild(badge);
  inner.appendChild(head);

  if (blueprint.customPanel?.enabled && blueprint.customPanel.pages?.length > 0) {
    const cp = blueprint.customPanel;
    const pg = cp.pages[0];
    if (cp.pages.length > 1) {
      const tabStrip = document.createElement('div');
      tabStrip.style.cssText = 'display:flex;gap:5px;margin-bottom:6px;flex-wrap:wrap;';
      cp.pages.forEach((p, i) => {
        const chip = document.createElement('span');
        chip.style.cssText = `font-size:11px;padding:2px 8px;border-radius:6px;border:1px solid ${i === 0 ? th.accent : th.borderColor};color:${i === 0 ? th.textColor : th.mutedColor};background:${cardBgRgba}`;
        chip.textContent = `${p.icon || ''} ${p.name}`;
        tabStrip.appendChild(chip);
      });
      inner.appendChild(tabStrip);
    }
    const stage = document.createElement('div');
    stage.style.cssText = `position:relative;width:100%;aspect-ratio:${cp.canvasWidth}/${cp.canvasHeight};border-radius:8px;overflow:hidden;border:1px solid ${th.borderColor};background:${pg.bgColor || 'rgba(8,12,22,0.55)'}`;
    if (pg.bgImage) {
      const bg = document.createElement('div');
      bg.style.cssText = `position:absolute;inset:0;background-image:url(${JSON.stringify(pg.bgImage)});background-size:cover;background-position:center;filter:blur(${pg.bgBlur || 0}px)`;
      stage.appendChild(bg);
    }
    if (pg.edges?.length) {
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none;overflow:visible;';
      const wm = new Map((pg.widgets || []).map((x) => [x.id, x]));
      for (const e of pg.edges) {
        const a = wm.get(e.from), b = wm.get(e.to);
        if (!a || !b) continue;
        const p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', buildSvgEdgePath(a, b, e.style));
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke', e.color || th.accent);
        p.setAttribute('stroke-width', String(e.width || 2));
        p.setAttribute('vector-effect', 'non-scaling-stroke');
        if (e.dashed) p.setAttribute('stroke-dasharray', '4 3');
        svg.appendChild(p);
      }
      stage.appendChild(svg);
    }
    const mockMap = new Map(collectFlatLeaves(blueprint.blocks).map((l) => [l.dotPath, l.block.defaultValue]));
    for (const w of (pg.widgets || []).slice().sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0))) {
      const node = document.createElement('div');
      node.style.cssText = `position:absolute;left:${w.x}%;top:${w.y}%;width:${w.w}%;height:${w.h}%;z-index:${w.zIndex || 5};background:${w.bgColor};border:1px solid ${w.borderColor};color:${w.textColor};font-size:${Math.max(9, Math.round(w.fontSize * 0.85))}px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px;overflow:hidden;box-sizing:border-box;${WIDGET_SHAPES[w.shape]?.css || ''}`;
      const v = w.bindPath && mockMap.has(w.bindPath) ? mockMap.get(w.bindPath) : w.staticText || w.label;
      if (w.type === 'box') {
        node.style.alignItems = 'flex-start';
        node.style.justifyContent = 'flex-start';
        node.innerHTML = `<span style="font-size:9px;opacity:.75">${escapeHtml(w.label)}</span>`;
      } else if (w.image) {
        node.innerHTML = `<img src="${escapeAttr(w.image)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${escapeAttr(w.imageFit)}" /><span style="position:relative;z-index:2;background:rgba(0,0,0,.55);padding:1px 4px;border-radius:4px;font-weight:700">${escapeHtml(String(v ?? ''))}</span>`;
      } else {
        node.innerHTML = `<span style="font-weight:700;text-align:center;line-height:1.15">${escapeHtml(String(v ?? w.label))}</span>`;
      }
      stage.appendChild(node);
    }
    inner.appendChild(stage);
    panel.appendChild(inner);
    container.appendChild(panel);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'sim-grid';

  function renderSimField(parent, blk) {
    if (blk.showInStatusBar === false) return;
    if (blk.kind === 'group') {
      const sub = document.createElement('div');
      sub.style.marginTop = '6px';
      sub.style.paddingLeft = '6px';
      sub.style.borderLeft = `2px solid ${th.accent}`;
      const title = document.createElement('div');
      title.className = 'sim-card-title';
      title.style.color = th.accent;
      title.textContent = blk.name;
      sub.appendChild(title);
      for (const c of blk.children || []) renderSimField(sub, c);
      parent.appendChild(sub);
      return;
    }
    if (blk.kind === 'record' || blk.kind === 'preaudit') {
      const row = document.createElement('div');
      row.className = 'sim-row';
      row.innerHTML = `<span class="sim-k" style="color:${escapeAttr(th.mutedColor)}">${escapeHtml(blk.name)}</span><span class="sim-v" style="color:${escapeAttr(th.mutedColor)};font-style:italic">动态列表（暂无）</span>`;
      parent.appendChild(row);
      return;
    }
    if (blk.kind === 'number' && blk.min !== null && blk.max !== null && blk.max > blk.min && Number(blk.defaultValue) !== -1) {
      const pct = Math.max(0, Math.min(100, ((Number(blk.defaultValue) - blk.min) / (blk.max - blk.min)) * 100));
      const w = document.createElement('div');
      w.className = 'sim-bar-wrap';
      w.innerHTML = `
        <div class="sim-bar-top"><span class="sim-k" style="color:${escapeAttr(th.mutedColor)}">${escapeHtml(blk.name)}</span><span class="sim-v" style="color:${escapeAttr(th.textColor)}">${blk.defaultValue} / ${blk.max}</span></div>
        <div class="sim-bar"><div class="sim-bar-fill" style="width:${pct.toFixed(1)}%;background:linear-gradient(90deg,${escapeAttr(th.accent)},${escapeAttr(th.accent2)})"></div></div>
      `;
      parent.appendChild(w);
      return;
    }
    const row = document.createElement('div');
    row.className = 'sim-row';
    const rawVal = blk.defaultValue;
    const val =
      blk.kind === 'boolean'
        ? (rawVal ? '是' : '否')
        : rawVal === -1 || rawVal === '' || rawVal == null
          ? '待确定'
          : rawVal;
    row.innerHTML = `<span class="sim-k" style="color:${escapeAttr(th.mutedColor)}">${escapeHtml(blk.name)}</span><span class="sim-v" style="color:${escapeAttr(th.textColor)}">${escapeHtml(String(val))}</span>`;
    parent.appendChild(row);
  }

  for (const top of blueprint.blocks || []) {
    if (top.showInStatusBar === false) continue;
    const card = document.createElement('div');
    card.className = 'sim-card';
    card.style.background = cardBgRgba;
    card.style.border = `1px solid ${th.borderColor}`;
    card.style.borderRadius = `${Math.max(4, th.radius - 2)}px`;
    card.style.backdropFilter = 'blur(8px)';
    const h = document.createElement('div');
    h.className = 'sim-card-title';
    h.style.color = th.accent;
    h.textContent = top.name;
    card.appendChild(h);
    if (top.kind === 'group') {
      for (const c of top.children || []) renderSimField(card, c);
    } else {
      renderSimField(card, top);
    }
    grid.appendChild(card);
  }

  inner.appendChild(grid);
  panel.appendChild(inner);
  container.appendChild(panel);
}

// =========================================================================
// Tab 2: Custom Theme & Image Beautifier Controls
// =========================================================================
function renderThemePresets() {
  const wrap = document.getElementById('theme-preset-grid');
  if (!wrap) return;
  wrap.innerHTML = '';
  const activeKey = state.blueprint.theme?.preset || 'cyber_night';
  for (const [key, p] of Object.entries(THEME_PRESETS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-preset-btn' + (key === activeKey ? ' active' : '');
    btn.dataset.themePreset = key;
    btn.innerHTML = `
      <div class="theme-swatches">
        <span class="theme-swatch" style="background:${p.panelBg}"></span>
        <span class="theme-swatch" style="background:${p.cardBg}"></span>
        <span class="theme-swatch" style="background:${p.accent}"></span>
        <span class="theme-swatch" style="background:${p.accent2}"></span>
      </div>
      <span>${escapeHtml(p.label.split('（')[0])}</span>
    `;
    btn.addEventListener('click', () => {
      const prev = state.blueprint.theme || {};
      state.blueprint.theme = normalizeTheme({
        ...prev,
        ...p,
        preset: key,
      });
      syncThemeInputsFromState();
      renderThemePresets();
      renderButtonShapePicker();
      refreshLiveOnly();
      showToast(`已切换美化风格：${p.label.split('（')[0]}`);
    });
    wrap.appendChild(btn);
  }
}

const SHAPE_GLYPHS = {
  pill: 'width:32px;height:16px;border-radius:999px;',
  circle: 'border-radius:50%;',
  rounded_square: 'border-radius:6px;',
  sharp: 'width:30px;height:16px;border-radius:2px;',
  diamond: 'clip-path:polygon(50% 0%,100% 50%,50% 100%,0% 50%);',
  hexagon: 'clip-path:polygon(25% 4%,75% 4%,100% 50%,75% 96%,25% 96%,0% 50%);',
  shield: 'clip-path:polygon(50% 0%,96% 16%,96% 62%,50% 100%,4% 62%,4% 16%);',
  free_image: 'border-radius:6px;background:repeating-conic-gradient(#475569 0% 25%, #1e293b 0% 50%) 50% / 8px 8px;border:1px dashed #60a5fa;',
};

let stagePanelOpenOverride = null;

function renderButtonShapePicker() {
  const wrap = document.getElementById('btn-shape-grid');
  if (!wrap) return;
  wrap.innerHTML = '';
  const activeShape = state.blueprint.theme?.buttonShape || 'pill';
  for (const [key, info] of Object.entries(BUTTON_SHAPES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shape-btn' + (key === activeShape ? ' active' : '');
    btn.dataset.btnShape = key;
    btn.innerHTML = `<span class="shape-glyph" style="${SHAPE_GLYPHS[key] || ''}"></span><span>${escapeHtml(info.label.replace('（无框）', ''))}</span>`;
    btn.addEventListener('click', () => {
      state.blueprint.theme.buttonShape = key;
      if (key === 'free_image') {
        state.blueprint.theme.buttonImageFit = 'contain';
      }
      syncThemeInputsFromState();
      renderButtonShapePicker();
      refreshLiveOnly();
      showToast(`已切换按钮形状：${info.label}`);
    });
    wrap.appendChild(btn);
  }
}

function buildSimTriggerButton(th, onClick) {
  const cardBgRgba = hexToRgbaBrowser(th.cardBg, th.cardOpacity / 100);
  const shapeInfo = BUTTON_SHAPES[th.buttonShape] || BUTTON_SHAPES.pill;
  const isWide = th.buttonShape === 'pill' || th.buttonShape === 'sharp';
  const hasImg = Boolean(th.buttonImage);
  const showLabel = !hasImg || isWide || th.buttonShowLabelWithImage;
  const size = th.buttonSize;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sim-trigger-btn';
  btn.title = `${th.buttonLabel || '状态栏'}（点击测试展开/收起）`;
  btn.style.cssText = [
    'position:relative',
    'display:inline-flex',
    'align-items:center',
    'justify-content:center',
    'gap:7px',
    isWide ? `min-width:${size}px;height:${Math.max(32, Math.round(size * 0.72))}px` : `width:${size}px;height:${size}px`,
    `background:${hasImg && !isWide ? 'transparent' : cardBgRgba}`,
    `color:${th.textColor}`,
    `border:1.5px solid ${th.accent}`,
    'box-shadow:0 4px 16px rgba(0,0,0,0.4)',
    'cursor:pointer',
    'font-size:12px',
    'font-weight:700',
    'overflow:hidden',
    shapeInfo.css,
    th.buttonAnim === 'float' ? 'animation:simBtnFloat 2.8s ease-in-out infinite' : '',
    th.buttonAnim === 'pulse' ? 'animation:simBtnPulse 2.4s ease-in-out infinite' : '',
  ]
    .filter(Boolean)
    .join(';');

  if (hasImg) {
    const img = document.createElement('img');
    img.src = th.buttonImage;
    img.alt = th.buttonLabel || '';
    img.style.width = isWide ? `${Math.max(22, Math.round(size * 0.52))}px` : '100%';
    img.style.height = isWide ? `${Math.max(22, Math.round(size * 0.52))}px` : '100%';
    img.style.objectFit = th.buttonShape === 'free_image' ? 'contain' : th.buttonImageFit;
    img.style.borderRadius = isWide ? '6px' : '0';
    img.style.display = 'block';
    img.style.pointerEvents = 'none';
    btn.appendChild(img);
  }
  if (showLabel) {
    const lbl = document.createElement('span');
    lbl.textContent = th.buttonLabel || '状态栏';
    lbl.style.whiteSpace = 'nowrap';
    lbl.style.pointerEvents = 'none';
    if (hasImg && !isWide) {
      lbl.style.position = 'absolute';
      lbl.style.bottom = '2px';
      lbl.style.left = '50%';
      lbl.style.transform = 'translateX(-50%)';
      lbl.style.fontSize = '10px';
      lbl.style.padding = '1px 6px';
      lbl.style.borderRadius = '999px';
      lbl.style.background = hexToRgbaBrowser(th.panelBg, 0.85);
      lbl.style.color = th.textColor;
    }
    btn.appendChild(lbl);
  }
  btn.addEventListener('click', onClick);
  return btn;
}

function renderBeautifyStage() {
  const stage = document.getElementById('beautify-live-stage');
  if (!stage || !state.artifacts) return;
  const bp = state.artifacts.blueprint;
  const th = normalizeTheme(bp.theme);
  const isFloating = Boolean(BUTTON_POSITIONS[th.buttonPosition]?.floating) || th.panelMode !== 'inline_bottom';
  const effectiveMode = isFloating && th.panelMode === 'inline_bottom' ? 'floating_popup' : th.panelMode;
  const isOpen = stagePanelOpenOverride !== null ? stagePanelOpenOverride : th.panelDefaultOpen;

  stage.innerHTML = '';
  const shell = document.createElement('div');
  shell.className = 'mock-chat-shell';

  // Simulated AI message
  const msg = document.createElement('div');
  msg.className = 'mock-chat-msg';
  msg.innerHTML = `<div class="mock-chat-author">🎭 ${escapeHtml(bp.meta.projectName)} · 模拟 AI 回复楼层</div><div>微风吹过广场，远处的钟声回荡在夜色之中……（点击你的自定义按钮即可实时体验面板展开与收起！）</div>`;
  shell.appendChild(msg);

  const toggleOpen = () => {
    stagePanelOpenOverride = !isOpen;
    renderBeautifyStage();
  };

  if (!isFloating) {
    // Inline bottom floor mode
    if (th.showTriggerButton || !th.panelDefaultOpen) {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent =
        th.buttonPosition === 'inline_left' ? 'flex-start' : th.buttonPosition === 'inline_center' ? 'center' : 'flex-end';
      row.appendChild(buildSimTriggerButton(th, toggleOpen));
      shell.appendChild(row);
    }
    if (isOpen) {
      const wrap = document.createElement('div');
      wrap.className = 'mock-panel-wrap';
      renderStatusSimulation(wrap, bp);
      shell.appendChild(wrap);
    }
  } else {
    // Floating / Modal / Drawer mode inside simulated tavern screen
    const scaledX = Math.min(80, Math.round(th.buttonOffsetX * 0.65));
    const scaledY = Math.min(80, Math.round(th.buttonOffsetY * 0.45));

    if (isOpen && (effectiveMode === 'center_modal' || effectiveMode === 'side_drawer')) {
      const backdrop = document.createElement('div');
      backdrop.className = 'mock-backdrop';
      backdrop.addEventListener('click', toggleOpen);
      shell.appendChild(backdrop);
    }

    if (isOpen) {
      const wrap = document.createElement('div');
      wrap.className = `mock-panel-wrap mode-${effectiveMode}`;
      if (effectiveMode === 'floating_popup') {
        if (th.buttonPosition.includes('left')) wrap.style.left = '12px';
        else wrap.style.right = '12px';
        if (th.buttonPosition.includes('top')) wrap.style.top = `${scaledY + th.buttonSize + 10}px`;
        else wrap.style.bottom = `${scaledY + th.buttonSize + 10}px`;
      }
      renderStatusSimulation(wrap, bp);
      shell.appendChild(wrap);
    }

    const trig = buildSimTriggerButton(th, toggleOpen);
    trig.style.position = 'absolute';
    trig.style.zIndex = '15';
    switch (th.buttonPosition) {
      case 'bottom_left':
        trig.style.left = `${scaledX}px`;
        trig.style.bottom = `${scaledY}px`;
        break;
      case 'top_right':
        trig.style.right = `${scaledX}px`;
        trig.style.top = `${scaledY}px`;
        break;
      case 'top_left':
        trig.style.left = `${scaledX}px`;
        trig.style.top = `${scaledY}px`;
        break;
      case 'right_middle':
        trig.style.right = `${scaledX}px`;
        trig.style.top = '50%';
        trig.style.transform = 'translateY(-50%)';
        break;
      case 'left_middle':
        trig.style.left = `${scaledX}px`;
        trig.style.top = '50%';
        trig.style.transform = 'translateY(-50%)';
        break;
      default:
        trig.style.right = `${scaledX}px`;
        trig.style.bottom = `${scaledY}px`;
        break;
    }
    shell.appendChild(trig);
  }

  stage.appendChild(shell);
}

function syncThemeInputsFromState() {
  const th = normalizeTheme(state.blueprint.theme);
  state.blueprint.theme = th;
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v;
  };
  const setChk = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(v);
  };
  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  setVal('theme-panel-mode', th.panelMode);
  setVal('theme-btn-position', th.buttonPosition);
  setVal('theme-btn-ox', th.buttonOffsetX);
  setTxt('val-btn-ox', `${th.buttonOffsetX}px`);
  setVal('theme-btn-oy', th.buttonOffsetY);
  setTxt('val-btn-oy', `${th.buttonOffsetY}px`);
  setVal('theme-panel-width', th.panelWidth);
  setTxt('val-panel-width', `${th.panelWidth}px`);
  setVal('theme-btn-size', th.buttonSize);
  setTxt('val-btn-size', `${th.buttonSize}px`);
  setVal('theme-btn-url', th.buttonImage.startsWith('data:') ? '' : th.buttonImage);
  setTxt(
    'theme-btn-size-hint',
    th.buttonImage
      ? th.buttonImage.startsWith('data:')
        ? `已嵌入按钮图片（约 ${Math.round((th.buttonImage.length * 0.75) / 1024)} KB）`
        : '已设置按钮外链图片'
      : '未选图片（使用主题样式按钮）',
  );
  setVal('theme-btn-label', th.buttonLabel);
  setVal('theme-btn-fit', th.buttonImageFit);
  setVal('theme-btn-anim', th.buttonAnim);
  setChk('theme-show-btn', th.showTriggerButton);
  setChk('theme-default-open', th.panelDefaultOpen);
  setChk('theme-btn-show-lbl', th.buttonShowLabelWithImage);
  setChk('theme-btn-draggable', th.buttonDraggable);

  setVal('theme-bg-url', th.bgImage.startsWith('data:') ? '' : th.bgImage);
  setTxt(
    'theme-bg-size-hint',
    th.bgImage
      ? th.bgImage.startsWith('data:')
        ? `已嵌入压缩图片（约 ${Math.round((th.bgImage.length * 0.75) / 1024)} KB）`
        : '已设置外链背景图'
      : '未设置背景图',
  );
  setVal('theme-bg-dim', th.bgDim);
  setTxt('val-bg-dim', `${th.bgDim}%`);
  setVal('theme-bg-blur', th.bgBlur);
  setTxt('val-bg-blur', `${th.bgBlur}px`);
  setVal('theme-bg-fit', th.bgFit);
  setVal('theme-bg-pos', th.bgPosition);
  setVal('theme-avatar-url', th.avatarImage.startsWith('data:') ? '' : th.avatarImage);
  setVal('theme-avatar-size', th.avatarSize);
  setTxt('val-avatar-size', `${th.avatarSize}px`);
  setVal('theme-subtitle', th.headerSubtitle);
  setVal('theme-panel-bg', th.panelBg);
  setVal('theme-card-bg', th.cardBg);
  setVal('theme-accent', th.accent);
  setVal('theme-accent2', th.accent2);
  setVal('theme-text-color', th.textColor);
  setVal('theme-muted-color', th.mutedColor);
  setVal('theme-card-opacity', th.cardOpacity);
  setTxt('val-card-opacity', `${th.cardOpacity}%`);
  setVal('theme-radius', th.radius);
  setTxt('val-radius', `${th.radius}px`);
  setVal('theme-font', th.fontPreset);
  setVal('theme-border-color', th.borderColor);
  setVal('theme-custom-css', th.customCss);
}

async function applyImportedCoverAs(targetField) {
  if (!state.importedCardId) {
    showToast('请先在顶部导入一张 PNG 角色卡，才能一键复用它的封面图！');
    return;
  }
  try {
    const res = await apiFetch(`/api/cards/cover?cardId=${encodeURIComponent(state.importedCardId)}`);
    const opts =
      targetField === 'avatarImage' || targetField === 'buttonImage'
        ? { maxWidth: 256, maxHeight: 256, quality: 0.86, preserveAlpha: true }
        : { maxWidth: 920, maxHeight: 640, quality: 0.8 };
    const compressed = await compressImageToDataUrl(res.dataUrl, opts);
    state.blueprint.theme[targetField] = compressed;
    if (targetField === 'bgImage' && state.blueprint.theme.bgPosition === 'center') {
      state.blueprint.theme.bgPosition = 'top';
    }
    if (targetField === 'buttonImage' && (state.blueprint.theme.buttonShape === 'pill' || state.blueprint.theme.buttonShape === 'sharp')) {
      state.blueprint.theme.buttonShape = 'circle';
    }
    syncThemeInputsFromState();
    renderButtonShapePicker();
    refreshLiveOnly();
    const msgMap = {
      avatarImage: '已复用当前角色卡封面作为标题头像！',
      buttonImage: '已复用当前角色卡封面作为呼出按钮图片！',
      bgImage: '已将当前角色卡封面压缩设为状态栏背景图！',
    };
    showToast(msgMap[targetField] || '已应用封面图！');
  } catch (err) {
    showToast('读取封面失败：' + err.message);
  }
}

function renderArtifactsPreview() {
  const art = state.artifacts;
  const key = state.activeArtifact;
  document.getElementById('artifact-tip').textContent = ARTIFACT_TIPS[key] || '';

  const codeEl = document.getElementById('artifact-code');
  const simEl = document.getElementById('status-live-preview');

  if (key === 'statusPreview') {
    codeEl.classList.add('hidden');
    simEl.classList.remove('hidden');
    renderStatusSimulation(simEl, art.blueprint);
  } else {
    simEl.classList.add('hidden');
    codeEl.classList.remove('hidden');
    codeEl.textContent = art[key] || '';
  }
}

// =========================================================================
// Render: Tab 2 (Regex & Advanced 3-pack)
// =========================================================================
function renderRegexCards() {
  const container = document.getElementById('regex-cards');
  container.innerHTML = '';
  const scripts = state.artifacts.regexScripts || [];
  scripts.forEach((s, idx) => {
    const card = document.createElement('div');
    card.className = 'regex-card';
    const flags = [
      '作用域：AI输出',
      s.markdownOnly ? '✔ 仅影响显示' : null,
      s.promptOnly ? '✔ 仅影响后端提示词' : null,
      s.runOnEdit ? '✔ 在编辑时运行' : null,
      s.maxDepth ? `最大深度：${s.maxDepth}` : null,
    ].filter(Boolean);

    card.innerHTML = `
      <div class="regex-card-head">
        <span class="regex-card-title">${idx + 1}. ${escapeHtml(s.scriptName)}</span>
        <div class="canvas-actions">
          <button class="btn btn-xs btn-copy-find" type="button">复制正则</button>
          ${s.replaceString ? '<button class="btn btn-xs btn-copy-repl" type="button">复制替换为</button>' : ''}
        </div>
      </div>
      <div class="regex-flags">
        ${flags.map((f) => `<span class="flag-chip ${f.includes('最大深度') ? 'warn' : ''}">${escapeHtml(f)}</span>`).join('')}
      </div>
      <div class="regex-pattern"><code>${escapeHtml(s.findRegex)}</code></div>
      <div class="regex-note">${escapeHtml(s._guideNote || '')}</div>
    `;
    card.querySelector('.btn-copy-find').addEventListener('click', () => copyText(s.findRegex, `已复制「${s.scriptName}」的查找正则`));
    const replBtn = card.querySelector('.btn-copy-repl');
    if (replBtn) {
      replBtn.addEventListener('click', () => copyText(s.replaceString, `已复制「${s.scriptName}」的替换内容`));
    }
    container.appendChild(card);
  });
}

function renderAdvancedWorkshop() {
  const leaves = collectFlatLeaves(state.blueprint.blocks).filter((l) => !l.isCollection);

  // 1. JS Auto Worldbook rules
  const ejsWrap = document.getElementById('ejs-rules-list');
  ejsWrap.innerHTML = '';
  state.blueprint.ejsRules.forEach((r, idx) => {
    const row = document.createElement('div');
    row.className = 'ejs-rule-row';
    const pathOptions = leaves
      .map((l) => `<option value="${escapeAttr(l.dotPath)}" ${l.dotPath === r.path ? 'selected' : ''}>${escapeHtml(l.dotPath)}</option>`)
      .join('');
    const customOpt = r.path && !leaves.some((l) => l.dotPath === r.path) ? `<option value="${escapeAttr(r.path)}" selected>${escapeHtml(r.path)}</option>` : '';

    row.innerHTML = `
      <span class="ejs-word">如果</span>
      <select class="ejs-path">${customOpt}${pathOptions || '<option value="">（先建变量积木）</option>'}</select>
      <select class="ejs-op">
        <option value="===" ${r.operator === '===' ? 'selected' : ''}>等于 (===)</option>
        <option value="!==" ${r.operator === '!==' ? 'selected' : ''}>不等于 (!==)</option>
        <option value=">=" ${r.operator === '>=' ? 'selected' : ''}>大于等于 (&gt;=)</option>
        <option value="<=" ${r.operator === '<=' ? 'selected' : ''}>小于等于 (&lt;=)</option>
        <option value="includes" ${r.operator === 'includes' ? 'selected' : ''}>包含文本</option>
      </select>
      <input class="ejs-val" type="text" value="${escapeAttr(r.value)}" placeholder="触发值，如 秩序期" style="width:110px" />
      <span class="ejs-word">➔ 开启条目</span>
      <input class="ejs-entry" list="imported-wb-entries-datalist" type="text" value="${escapeAttr(r.entryName)}" placeholder="输入或下拉选世界书条目名" style="flex:1;min-width:140px" />
      <button class="icon-btn del" type="button" title="删除">✕</button>
    `;
    row.querySelector('.ejs-path').addEventListener('change', (e) => {
      r.path = e.target.value;
      refreshLiveOnly();
    });
    row.querySelector('.ejs-op').addEventListener('change', (e) => {
      r.operator = e.target.value;
      refreshLiveOnly();
    });
    row.querySelector('.ejs-val').addEventListener('input', (e) => {
      r.value = e.target.value;
      refreshLiveOnly();
    });
    row.querySelector('.ejs-entry').addEventListener('input', (e) => {
      r.entryName = e.target.value;
      refreshLiveOnly();
    });
    row.querySelector('.del').addEventListener('click', () => {
      state.blueprint.ejsRules.splice(idx, 1);
      refreshAll();
    });
    ejsWrap.appendChild(row);
  });

  // 2. Frontend Write Targets
  const feWrap = document.getElementById('fe-targets-list');
  feWrap.innerHTML = '';
  const writableLeaves = leaves.filter((l) => l.block.access !== 'readonly');
  state.blueprint.frontendWriteTargets.forEach((t, idx) => {
    const row = document.createElement('div');
    row.className = 'ejs-rule-row';
    row.style.borderLeftColor = '#3b82f6';
    const pathOptions = writableLeaves
      .map((l) => `<option value="${escapeAttr(l.dotPath)}" ${l.dotPath === t.path ? 'selected' : ''}>${escapeHtml(l.dotPath)}</option>`)
      .join('');
    row.innerHTML = `
      <span class="ejs-word">写入路径</span>
      <select class="fe-path">${pathOptions || '<option value="">（无可用变量）</option>'}</select>
      <span class="ejs-word">示例值</span>
      <input class="fe-val" type="text" value="${escapeAttr(String(t.sampleValue ?? ''))}" placeholder="写入值" style="flex:1;min-width:100px" />
      <button class="icon-btn del" type="button" title="删除">✕</button>
    `;
    row.querySelector('.fe-path').addEventListener('change', (e) => {
      t.path = e.target.value;
      refreshLiveOnly();
    });
    row.querySelector('.fe-val').addEventListener('input', (e) => {
      const raw = e.target.value;
      const num = Number(raw);
      t.sampleValue = raw !== '' && Number.isFinite(num) ? num : raw;
      refreshLiveOnly();
    });
    row.querySelector('.del').addEventListener('click', () => {
      state.blueprint.frontendWriteTargets.splice(idx, 1);
      refreshAll();
    });
    feWrap.appendChild(row);
  });

  // 3. Preaudit status bar
  const preaudits = collectFlatLeaves(state.blueprint.blocks).filter((l) => l.block.kind === 'preaudit');
  const paBar = document.getElementById('preaudit-status-bar');
  if (preaudits.length > 0) {
    paBar.innerHTML = `
      <span>✅ 已检测到 <strong>${preaudits.length}</strong> 个预审核队列积木：<code>${escapeHtml(preaudits.map((p) => p.dotPath).join(', '))}</code>（Zod、valid_paths 与 &lt;Analysis&gt; 均已自动联动）</span>
    `;
  } else {
    paBar.innerHTML = `
      <span>当前画布还没有「预审核队列」积木。点右侧按钮可一键添加！</span>
      <button id="btn-quick-add-preaudit" class="btn btn-primary btn-xs" type="button">＋ 一键添加预审核队列积木</button>
    `;
    document.getElementById('btn-quick-add-preaudit').addEventListener('click', () => {
      addBlockToParent('preaudit', 'root');
      showToast('已添加「预审核队列」积木，Zod/白名单/前端提交代码已同步生成！');
    });
  }

  document.getElementById('adv-ejs-code').textContent = state.artifacts.advancedEjsJs;
  document.getElementById('adv-fe-code').textContent = state.artifacts.frontendWriteJs;
  document.getElementById('adv-preaudit-code').textContent = state.artifacts.preauditFrontendJs;
}

// =========================================================================
// Render: Tab 3 (Doctor & Auditor)
// =========================================================================
function renderSymptomForm() {
  const form = document.getElementById('symptom-form');
  form.innerHTML = '';
  for (const [key, q] of Object.entries(SYMPTOM_QUESTIONS)) {
    const label = document.createElement('label');
    label.className = 'field';
    const selHtml = q.options
      .map((o) => `<option value="${o.value}" ${state.symptoms[key] === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
      .join('');
    label.innerHTML = `<span>${escapeHtml(q.label)}</span><select data-symptom="${key}">${selHtml}</select>`;
    label.querySelector('select').addEventListener('change', (e) => {
      state.symptoms[key] = e.target.value;
      renderDiagnosis();
    });
    form.appendChild(label);
  }
  renderDiagnosis();
}

function renderDiagnosis() {
  const cards = diagnoseSymptoms(state.symptoms);
  const out = document.getElementById('diagnosis-results');
  out.innerHTML = '';
  for (const c of cards) {
    const el = document.createElement('div');
    el.className = `diag-card sev-${c.severity}`;
    el.innerHTML = `
      <h4>${escapeHtml(c.title)}</h4>
      <p>${escapeHtml(c.rootCause)}</p>
      <ol>${c.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
    `;
    out.appendChild(el);
  }
}

function runStaticAudit() {
  const uv = document.getElementById('audit-update-block').value;
  const zod = document.getElementById('audit-zod-code').value;
  const fmt = document.getElementById('audit-output-format').value;

  const all = [
    ...auditUpdateBlock(uv, state.blueprint).map((x) => ({ ...x, scope: '变量更新块' })),
    ...auditZodCode(zod).map((x) => ({ ...x, scope: 'Zod 脚本' })),
    ...auditOutputFormat(fmt).map((x) => ({ ...x, scope: '输出格式' })),
  ];

  const report = document.getElementById('audit-report');
  report.innerHTML = '';
  if (all.length === 0) {
    report.innerHTML = `<div class="hint">请在上方任意输入框粘贴内容，或点击「🧪 填入翻车样例」体验自动抓 Bug！</div>`;
    return;
  }

  for (const item of all) {
    const div = document.createElement('div');
    div.className = `audit-item sev-${item.severity}`;
    const icon = item.severity === 'error' ? '🔴' : item.severity === 'warn' ? '🟡' : item.severity === 'ok' ? '🟢' : '🔵';
    div.innerHTML = `
      <div class="audit-item-title">${icon} [${escapeHtml(item.scope)}] ${escapeHtml(item.message)}</div>
      ${item.fix ? `<div class="audit-item-fix">修复建议：${escapeHtml(item.fix)}</div>` : ''}
    `;
    report.appendChild(div);
  }
}

// =========================================================================
// Existing Card Import (PNG / JSON) & Miemie Auto-Adaptation & Compilation
// =========================================================================
async function refreshLocalCardList() {
  const sel = document.getElementById('local-card-select');
  if (!sel) return;
  try {
    const res = await apiFetch('/api/cards/local');
    const cards = res.cards || [];
    if (!cards.length) {
      sel.innerHTML = '<option value="">未扫到本地角色卡（可粘贴路径或上传）</option>';
      return;
    }
    sel.innerHTML =
      '<option value="">选择一张本机角色卡 (' + cards.length + ' 张)...</option>' +
      cards
        .map(
          (c) =>
            `<option value="${escapeAttr(c.path)}">[${escapeHtml(c.dirLabel)}] ${escapeHtml(c.name)} (${Math.round(c.size / 1024)}KB)</option>`,
        )
        .join('');
  } catch (err) {
    sel.innerHTML = `<option value="">扫描失败：${escapeHtml(err.message)}</option>`;
  }
}

function renderImportedCardBanner() {
  const banner = document.getElementById('imported-card-banner');
  const dl = document.getElementById('imported-wb-entries-datalist');
  if (!banner) return;
  const sum = state.importedCardSummary;
  if (!sum) {
    banner.classList.add('hidden');
    if (dl) dl.innerHTML = '';
    return;
  }
  banner.classList.remove('hidden');
  banner.classList.toggle('is-miemie', Boolean(sum.isMiemieCard));
  document.getElementById('imported-badge').textContent = sum.isMiemieCard
    ? '🐑 已识别咩系沙盒卡 · 专项适配已开启'
    : `🎴 已载入 ${String(sum.format || '').toUpperCase()} 角色卡`;
  document.getElementById('imported-card-name').textContent = sum.cardName;

  const bits = [`世界书 ${sum.entryCount} 条`];
  if (sum.characterCount) bits.push(`角色 ${sum.characterCount} 人`);
  if (sum.timelineCount) bits.push(`时间线 ${sum.timelineCount} 卷`);
  if (sum.parsedStatusFieldCount) bits.push(`已从原 status_format 自动拆出 ${sum.parsedStatusFieldCount} 个状态字段`);
  else if (sum.blockOrigin === 'existing_initvar') bits.push('已从原卡 [initvar] 还原积木');
  if (sum.hasExistingMvu) bits.push('原卡已有 MVU（编译将平滑覆盖升级）');
  document.getElementById('imported-card-stats').textContent = bits.join(' · ');

  if (dl) {
    const preferList = [
      ...(sum.timelines || []).map((t) => t.comment),
      ...(sum.allEntryNames || []),
    ];
    const uniq = Array.from(new Set(preferList)).slice(0, 120);
    dl.innerHTML = uniq.map((n) => `<option value="${escapeAttr(n)}"></option>`).join('');
  }
}

function applyImportedCardResponse(res) {
  state.importedCardId = res.cardId;
  state.importedCardSummary = res.summary;
  state.blueprint = normalizeBlueprint(res.suggestedBlueprint);
  document.getElementById('card-import-drawer')?.classList.add('hidden');
  state.selectedBlockId = null;
  state.collapsedIds.clear();
  if (res.summary?.isMiemieCard) {
    state.activeArtifact = 'floorStatusScriptJs';
    document.querySelectorAll('#preview-subtabs .subtab').forEach((b) => {
      b.classList.toggle('active', b.dataset.artifact === 'floorStatusScriptJs');
    });
  }
  syncMetaInputsFromState();
  syncThemeInputsFromState();
  renderThemePresets();
  renderButtonShapePicker();
  renderImportedCardBanner();
  refreshAll();
  const extra = res.summary?.isMiemieCard
    ? `识别为咩系卡，已自动拆解 ${res.summary.parsedStatusFieldCount || 0} 个状态字段并切换楼底脚本模式！`
    : '已导入并生成初始积木板！';
  showToast(`已导入「${res.summary?.cardName || '角色卡'}」：${extra}`);
}

async function importCardByPath(filePath) {
  const p = String(filePath || '').trim();
  if (!p) {
    showToast('请先选择本机卡或输入 .png / .json 路径');
    return;
  }
  try {
    const res = await apiFetch('/api/cards/import-path', {
      method: 'POST',
      body: JSON.stringify({ filePath: p }),
    });
    applyImportedCardResponse(res);
  } catch (err) {
    showToast('导入失败：' + err.message);
  }
}

async function importCardByUpload(file) {
  if (!file) return;
  try {
    const b64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取本地文件失败'));
      reader.readAsDataURL(file);
    });
    const res = await apiFetch('/api/cards/import-upload', {
      method: 'POST',
      body: JSON.stringify({ fileName: file.name, base64: b64 }),
    });
    applyImportedCardResponse(res);
  } catch (err) {
    showToast('上传解析失败：' + err.message);
  }
}

async function handleCompileCard() {
  if (!state.importedCardId && !state.blueprint.meta.targetCardPath) {
    showToast('请先在顶部导入一张现有 PNG 或 JSON 角色卡，再编译成品卡副本！');
    return;
  }
  try {
    const res = await apiFetch('/api/cards/compile', {
      method: 'POST',
      body: JSON.stringify({
        cardId: state.importedCardId,
        blueprint: state.blueprint,
      }),
    });
    const targetPath = res.pngPath || res.jsonPath || res.outFolder;
    const disabledNote = res.report?.disabledXmlStatusEntries?.length
      ? `（已自动关闭原卡旧 XML 状态栏：${res.report.disabledXmlStatusEntries.join('、')}）`
      : '';
    showExportResult(
      `🎴 MVU 成品卡副本已编译生成${disabledNote}`,
      `可直接导入酒馆：${targetPath}`,
      res.files,
      res.handoffPrompt,
    );
    switchMainTab('export');
    showToast('成品 MVU 角色卡副本编译成功（原卡未被改动）！');
  } catch (err) {
    showToast('编译失败：' + err.message);
  }
}

// =========================================================================
// Tab 4: Save, Export & Blueprints History
// =========================================================================
async function refreshSavedBlueprints() {
  const wrap = document.getElementById('saved-blueprints-list');
  try {
    const data = await apiFetch('/api/blueprints');
    wrap.innerHTML = '';
    if (!data.items?.length) {
      wrap.innerHTML = '<div class="hint">暂无已保存的蓝图，点击「保存蓝图」即可存下当前积木配置。</div>';
      return;
    }
    for (const item of data.items) {
      const div = document.createElement('div');
      div.className = 'saved-item';
      div.innerHTML = `
        <div>
          <div class="saved-item-name">${escapeHtml(item.projectName)}</div>
          <div class="saved-item-meta">${escapeHtml(item.file)} · ${item.savedAt ? new Date(item.savedAt).toLocaleString() : ''}</div>
        </div>
        <button class="btn btn-xs btn-load-bp" type="button">载入画布</button>
      `;
      div.querySelector('.btn-load-bp').addEventListener('click', async () => {
        try {
          const loaded = await apiFetch(`/api/blueprints/load?file=${encodeURIComponent(item.file)}`);
          state.blueprint = normalizeBlueprint(loaded.blueprint);
          state.selectedBlockId = null;
          syncMetaInputsFromState();
          refreshAll();
          switchMainTab('builder');
          showToast(`已载入蓝图「${state.blueprint.meta.projectName}」`);
        } catch (err) {
          showToast('载入失败：' + err.message);
        }
      });
      wrap.appendChild(div);
    }
  } catch (err) {
    wrap.innerHTML = `<div class="hint">读取列表失败：${escapeHtml(err.message)}</div>`;
  }
}

function showExportResult(title, pathStr, files, handoffPrompt) {
  const box = document.getElementById('export-result-box');
  box.classList.remove('hidden');
  document.getElementById('export-result-title').textContent = title;
  document.getElementById('export-result-path').textContent = pathStr;
  const ul = document.getElementById('export-file-list');
  ul.innerHTML = (files || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('');
  document.getElementById('handoff-prompt-box').textContent = handoffPrompt || '';
}

async function handleSaveBlueprint() {
  try {
    const res = await apiFetch('/api/blueprints/save', {
      method: 'POST',
      body: JSON.stringify({ blueprint: state.blueprint }),
    });
    showExportResult('💾 蓝图已保存', `保存位置：${res.path}`, [res.file], res.handoffPrompt);
    switchMainTab('export');
    refreshSavedBlueprints();
    showToast('蓝图保存成功！');
  } catch (err) {
    showToast('保存失败：' + err.message);
  }
}

async function handleExportBundle() {
  try {
    const res = await apiFetch('/api/export', {
      method: 'POST',
      body: JSON.stringify({ blueprint: state.blueprint }),
    });
    showExportResult('📦 MVU 完整组件包已导出', `导出目录：${res.exportDir}`, res.files, res.handoffPrompt);
    switchMainTab('export');
    showToast(`已导出 ${res.files.length} 个即用文件！`);
  } catch (err) {
    showToast('导出失败：' + err.message);
  }
}

// =========================================================================
// Master Refresh & Event Binding
// =========================================================================
let canvasDesigner = null;

function refreshLiveOnly() {
  state.artifacts = generateAllArtifacts(state.blueprint);
  saveDraft();
  renderCanvas();
  renderArtifactsPreview();
  renderBeautifyStage();
  renderRegexCards();
  document.getElementById('adv-ejs-code').textContent = state.artifacts.advancedEjsJs;
  document.getElementById('adv-fe-code').textContent = state.artifacts.frontendWriteJs;
  document.getElementById('adv-preaudit-code').textContent = state.artifacts.preauditFrontendJs;
}

function refreshAll() {
  state.artifacts = generateAllArtifacts(state.blueprint);
  saveDraft();
  renderCanvas();
  renderInspector();
  renderArtifactsPreview();
  renderBeautifyStage();
  renderRegexCards();
  renderAdvancedWorkshop();
  if (canvasDesigner) canvasDesigner.onBlueprintChanged();
}

function switchMainTab(tabName) {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `tab-${tabName}`);
  });
  if (tabName === 'export') refreshSavedBlueprints();
  if (tabName === 'canvas' && canvasDesigner) canvasDesigner.renderDesigner();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

function bindGlobalEvents() {
  // Main nav tabs
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  // Topbar import drawer toggle
  document.getElementById('btn-toggle-import-drawer')?.addEventListener('click', () => {
    document.getElementById('card-import-drawer')?.classList.toggle('hidden');
  });

  // Design subtabs (🎮 自由画布 & 分支树 vs 🎨 呼出按钮 & 外观皮肤)
  document.querySelectorAll('#design-subtabs .subtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.design;
      document.querySelectorAll('#design-subtabs .subtab').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.design-pane').forEach((p) => p.classList.toggle('active', p.id === `design-pane-${target}`));
      document.getElementById('cp-canvas-quick-actions')?.classList.toggle('hidden', target !== 'canvas');
      if (target === 'skin') renderBeautifyStage();
      if (target === 'canvas' && canvasDesigner) canvasDesigner.renderDesigner();
    });
  });

  // Tools subtabs (⚙️ 正则与进阶三件套 vs 🩺 小白报错急诊 & 代码体检)
  document.querySelectorAll('#tools-subtabs .subtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tool;
      document.querySelectorAll('#tools-subtabs .subtab').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tool-pane').forEach((p) => p.classList.toggle('active', p.id === `tool-pane-${target}`));
    });
  });

  // Preview artifact subtabs
  document.querySelectorAll('#preview-subtabs .subtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeArtifact = btn.dataset.artifact;
      document.querySelectorAll('#preview-subtabs .subtab').forEach((b) => b.classList.toggle('active', b === btn));
      renderArtifactsPreview();
    });
  });

  // Advanced subtabs
  document.querySelectorAll('#adv-subtabs .subtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeAdvPane = btn.dataset.adv;
      document.querySelectorAll('#adv-subtabs .subtab').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.adv-pane').forEach((p) => p.classList.toggle('active', p.id === `adv-pane-${btn.dataset.adv}`));
    });
  });

  // Root canvas dropzone
  wireDropZone(document.getElementById('block-canvas'), 'root');

  // Preset loader
  document.getElementById('btn-apply-preset').addEventListener('click', () => {
    const key = document.getElementById('preset-select').value;
    const preset = PRESET_BLUEPRINTS[key];
    if (!preset) return;
    state.blueprint = structuredClone(preset.blueprint);
    state.selectedBlockId = null;
    state.collapsedIds.clear();
    syncMetaInputsFromState();
    syncThemeInputsFromState();
    renderThemePresets();
    renderButtonShapePicker();
    stagePanelOpenOverride = null;
    refreshAll();
    showToast(`已载入模板：${preset.label}`);
  });

  // Beautify tab controls
  const bindTheme = (id, key, transform = (v) => v, evt = 'input', labelId = null, unit = '') => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(evt, (e) => {
      const val = el.type === 'checkbox' ? Boolean(e.target.checked) : transform(e.target.value);
      state.blueprint.theme[key] = val;
      if (labelId) {
        const lbl = document.getElementById(labelId);
        if (lbl) lbl.textContent = `${val}${unit}`;
      }
      refreshLiveOnly();
    });
  };
  document.getElementById('theme-panel-mode')?.addEventListener('change', (e) => {
    const mode = e.target.value;
    state.blueprint.theme.panelMode = mode;
    if (mode !== 'inline_bottom' && !BUTTON_POSITIONS[state.blueprint.theme.buttonPosition]?.floating) {
      state.blueprint.theme.buttonPosition = 'bottom_right';
    }
    stagePanelOpenOverride = null;
    syncThemeInputsFromState();
    refreshLiveOnly();
  });
  document.getElementById('theme-btn-position')?.addEventListener('change', (e) => {
    const pos = e.target.value;
    state.blueprint.theme.buttonPosition = pos;
    if (BUTTON_POSITIONS[pos]?.floating && state.blueprint.theme.panelMode === 'inline_bottom') {
      state.blueprint.theme.panelMode = 'floating_popup';
    }
    stagePanelOpenOverride = null;
    syncThemeInputsFromState();
    refreshLiveOnly();
  });
  bindTheme('theme-btn-ox', 'buttonOffsetX', Number, 'input', 'val-btn-ox', 'px');
  bindTheme('theme-btn-oy', 'buttonOffsetY', Number, 'input', 'val-btn-oy', 'px');
  bindTheme('theme-panel-width', 'panelWidth', Number, 'input', 'val-panel-width', 'px');
  bindTheme('theme-btn-size', 'buttonSize', Number, 'input', 'val-btn-size', 'px');
  bindTheme('theme-btn-label', 'buttonLabel');
  bindTheme('theme-btn-fit', 'buttonImageFit', (v) => v, 'change');
  bindTheme('theme-btn-anim', 'buttonAnim', (v) => v, 'change');
  bindTheme('theme-show-btn', 'showTriggerButton', Boolean, 'change');
  document.getElementById('theme-default-open')?.addEventListener('change', (e) => {
    state.blueprint.theme.panelDefaultOpen = Boolean(e.target.checked);
    stagePanelOpenOverride = null;
    refreshLiveOnly();
  });
  bindTheme('theme-btn-show-lbl', 'buttonShowLabelWithImage', Boolean, 'change');
  bindTheme('theme-btn-draggable', 'buttonDraggable', Boolean, 'change');

  document.getElementById('theme-btn-url')?.addEventListener('change', (e) => {
    state.blueprint.theme.buttonImage = e.target.value.trim();
    if (state.blueprint.theme.buttonImage && (state.blueprint.theme.buttonShape === 'pill' || state.blueprint.theme.buttonShape === 'sharp')) {
      state.blueprint.theme.buttonShape = 'circle';
    }
    syncThemeInputsFromState();
    renderButtonShapePicker();
    refreshLiveOnly();
  });
  document.getElementById('btn-theme-btn-upload')?.addEventListener('click', () => {
    document.getElementById('theme-btn-file').click();
  });
  document.getElementById('theme-btn-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, { maxWidth: 256, maxHeight: 256, quality: 0.88, preserveAlpha: true });
      state.blueprint.theme.buttonImage = dataUrl;
      if (state.blueprint.theme.buttonShape === 'pill' || state.blueprint.theme.buttonShape === 'sharp') {
        state.blueprint.theme.buttonShape = 'free_image';
        state.blueprint.theme.buttonImageFit = 'contain';
      }
      syncThemeInputsFromState();
      renderButtonShapePicker();
      refreshLiveOnly();
      showToast(`已导入按钮图片（保留透明底，约 ${Math.round((dataUrl.length * 0.75) / 1024)} KB）`);
    } catch (err) {
      showToast('处理按钮图片失败：' + err.message);
    }
    e.target.value = '';
  });
  document.getElementById('btn-theme-btn-cover')?.addEventListener('click', () => applyImportedCoverAs('buttonImage'));
  document.getElementById('btn-theme-btn-clear')?.addEventListener('click', () => {
    state.blueprint.theme.buttonImage = '';
    syncThemeInputsFromState();
    refreshLiveOnly();
    showToast('已清除按钮图片');
  });
  document.getElementById('btn-toggle-stage-panel')?.addEventListener('click', () => {
    const cur = stagePanelOpenOverride !== null ? stagePanelOpenOverride : state.blueprint.theme.panelDefaultOpen;
    stagePanelOpenOverride = !cur;
    renderBeautifyStage();
  });

  bindTheme('theme-bg-dim', 'bgDim', Number, 'input', 'val-bg-dim', '%');
  bindTheme('theme-bg-blur', 'bgBlur', Number, 'input', 'val-bg-blur', 'px');
  bindTheme('theme-bg-fit', 'bgFit', (v) => v, 'change');
  bindTheme('theme-bg-pos', 'bgPosition', (v) => v, 'change');
  bindTheme('theme-avatar-size', 'avatarSize', Number, 'input', 'val-avatar-size', 'px');
  bindTheme('theme-subtitle', 'headerSubtitle');
  bindTheme('theme-panel-bg', 'panelBg');
  bindTheme('theme-card-bg', 'cardBg');
  bindTheme('theme-accent', 'accent');
  bindTheme('theme-accent2', 'accent2');
  bindTheme('theme-text-color', 'textColor');
  bindTheme('theme-muted-color', 'mutedColor');
  bindTheme('theme-card-opacity', 'cardOpacity', Number, 'input', 'val-card-opacity', '%');
  bindTheme('theme-radius', 'radius', Number, 'input', 'val-radius', 'px');
  bindTheme('theme-font', 'fontPreset', (v) => v, 'change');
  bindTheme('theme-border-color', 'borderColor');
  bindTheme('theme-custom-css', 'customCss');

  document.getElementById('theme-bg-url')?.addEventListener('change', (e) => {
    state.blueprint.theme.bgImage = e.target.value.trim();
    syncThemeInputsFromState();
    refreshLiveOnly();
  });
  document.getElementById('theme-avatar-url')?.addEventListener('change', (e) => {
    state.blueprint.theme.avatarImage = e.target.value.trim();
    syncThemeInputsFromState();
    refreshLiveOnly();
  });

  document.getElementById('btn-theme-bg-upload')?.addEventListener('click', () => {
    document.getElementById('theme-bg-file').click();
  });
  document.getElementById('theme-bg-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, { maxWidth: 920, maxHeight: 640, quality: 0.8 });
      state.blueprint.theme.bgImage = dataUrl;
      syncThemeInputsFromState();
      refreshLiveOnly();
      showToast(`已嵌入背景图片（压缩后约 ${Math.round((dataUrl.length * 0.75) / 1024)} KB）`);
    } catch (err) {
      showToast('处理背景图失败：' + err.message);
    }
    e.target.value = '';
  });
  document.getElementById('btn-theme-bg-cover')?.addEventListener('click', () => applyImportedCoverAs('bgImage'));
  document.getElementById('btn-theme-bg-clear')?.addEventListener('click', () => {
    state.blueprint.theme.bgImage = '';
    syncThemeInputsFromState();
    refreshLiveOnly();
    showToast('已清除背景图片');
  });

  document.getElementById('btn-theme-avatar-upload')?.addEventListener('click', () => {
    document.getElementById('theme-avatar-file').click();
  });
  document.getElementById('theme-avatar-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, { maxWidth: 220, maxHeight: 220, quality: 0.85 });
      state.blueprint.theme.avatarImage = dataUrl;
      syncThemeInputsFromState();
      refreshLiveOnly();
      showToast('已嵌入标题头像图！');
    } catch (err) {
      showToast('处理头像失败：' + err.message);
    }
    e.target.value = '';
  });
  document.getElementById('btn-theme-avatar-cover')?.addEventListener('click', () => applyImportedCoverAs('avatarImage'));
  document.getElementById('btn-theme-avatar-clear')?.addEventListener('click', () => {
    state.blueprint.theme.avatarImage = '';
    syncThemeInputsFromState();
    refreshLiveOnly();
    showToast('已清除头像图');
  });
  document.getElementById('btn-reset-theme')?.addEventListener('click', () => {
    state.blueprint.theme = normalizeTheme({ preset: 'cyber_night' });
    stagePanelOpenOverride = null;
    syncThemeInputsFromState();
    renderThemePresets();
    renderButtonShapePicker();
    refreshLiveOnly();
    showToast('已重置为默认暗黑风格与默认按钮');
  });
  document.getElementById('btn-copy-themed-script')?.addEventListener('click', () => {
    copyText(state.artifacts.floorStatusScriptJs || '', '已复制带自定义图片美化的楼底状态栏脚本！');
  });
  document.getElementById('btn-copy-themed-html')?.addEventListener('click', () => {
    copyText(state.artifacts.statusBarHtml || '', '已复制带自定义图片美化的 iframe 状态栏 HTML！');
  });
  document.getElementById('btn-beautify-compile')?.addEventListener('click', handleCompileCard);

  // Topbar & Export buttons
  document.getElementById('btn-quick-save').addEventListener('click', handleSaveBlueprint);
  document.getElementById('btn-save-blueprint').addEventListener('click', handleSaveBlueprint);
  document.getElementById('btn-quick-export').addEventListener('click', handleExportBundle);
  document.getElementById('btn-export-bundle').addEventListener('click', handleExportBundle);
  document.getElementById('btn-compile-card').addEventListener('click', handleCompileCard);
  document.getElementById('btn-banner-compile').addEventListener('click', handleCompileCard);
  document.getElementById('btn-refresh-blueprints').addEventListener('click', refreshSavedBlueprints);

  // Existing Card Import controls
  document.getElementById('btn-refresh-local-cards').addEventListener('click', refreshLocalCardList);
  document.getElementById('btn-import-local').addEventListener('click', () => {
    const p = document.getElementById('local-card-select').value;
    importCardByPath(p);
  });
  document.getElementById('btn-import-path').addEventListener('click', () => {
    const p = document.getElementById('import-path-input').value;
    importCardByPath(p);
  });
  document.getElementById('btn-import-upload').addEventListener('click', () => {
    document.getElementById('import-file-input').click();
  });
  document.getElementById('import-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) importCardByUpload(file);
    e.target.value = '';
  });
  document.getElementById('btn-clear-imported').addEventListener('click', () => {
    state.importedCardId = null;
    state.importedCardSummary = null;
    renderImportedCardBanner();
    showToast('已解除原卡绑定（积木画布内容保留）');
  });

  document.getElementById('btn-copy-preview').addEventListener('click', () => {
    const key = state.activeArtifact === 'statusPreview' ? 'statusBarHtml' : state.activeArtifact;
    copyText(state.artifacts[key] || '', '已复制当前成品代码！');
  });

  document.getElementById('btn-copy-all-regex').addEventListener('click', () => {
    const clean = state.artifacts.regexScripts.map(({ _guideNote, ...rest }) => rest);
    copyText(JSON.stringify(clean, null, 2), '已复制全部 4+1 局部正则 JSON！');
  });

  document.querySelectorAll('.copy-adv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const text = document.getElementById(btn.dataset.target)?.textContent || '';
      copyText(text, '已复制进阶脚本代码！');
    });
  });

  document.getElementById('btn-copy-handoff').addEventListener('click', () => {
    const text = document.getElementById('handoff-prompt-box').textContent || '';
    copyText(text, '已复制交接指令，直接粘贴发给 ZCode 即可！');
  });

  const fillBtn = document.getElementById('btn-fill-zcode');
  if (fillBtn && IS_EMBEDDED) {
    fillBtn.classList.remove('hidden');
    fillBtn.addEventListener('click', async () => {
      const text = document.getElementById('handoff-prompt-box').textContent || '';
      const r = await sendToZcodeHost('fill_composer', { text, closeAfter: true });
      if (r.ok) showToast('已填入 ZCode 输入框，按回车即可发送！');
      else showToast(r.error || '填入失败，请点右侧复制按钮手动粘贴');
    });
  }

  // Expand / Collapse all
  document.getElementById('btn-expand-all').addEventListener('click', () => {
    state.collapsedIds.clear();
    renderCanvas();
  });
  document.getElementById('btn-collapse-all').addEventListener('click', () => {
    (function walk(list) {
      for (const b of list || []) {
        if (b.children?.length) {
          state.collapsedIds.add(b.id);
          walk(b.children);
        }
      }
    })(state.blueprint.blocks);
    renderCanvas();
  });

  // Meta input bindings
  const bindMeta = (id, key, transform = (v) => v, evt = 'input') => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(evt, (e) => {
      const val = el.type === 'checkbox' ? e.target.checked : e.target.value;
      state.blueprint.meta[key] = transform(val);
      refreshLiveOnly();
    });
  };
  bindMeta('project-name-input', 'projectName');
  bindMeta('meta-update-mode', 'updateMode', (v) => v, 'change');
  bindMeta('meta-cdn', 'cdn', (v) => v, 'change');
  bindMeta('meta-analysis-lang', 'analysisLang', (v) => v, 'change');
  bindMeta('meta-analysis-words', 'analysisMaxWords', (v) => Math.max(120, Math.min(800, Number(v) || 250)));
  bindMeta('meta-worldbook-name', 'worldbookName');
  bindMeta('meta-miemie-mode', 'miemieMode', Boolean, 'change');
  bindMeta('meta-first-turn-init', 'useFirstTurnInit', Boolean, 'change');
  bindMeta('meta-disable-xml-status', 'disableMiemieXmlStatus', Boolean, 'change');
  bindMeta('meta-status-mount', 'statusMountMode', (v) => v, 'change');
  bindMeta('opt-hide-update-display', 'hideUpdateBlockInDisplay', Boolean, 'change');
  bindMeta('opt-conflict-safe-regex', 'useConflictSafeRegex', Boolean, 'change');
  bindMeta('opt-include-statusbar-regex', 'includeStatusBarRegex', Boolean, 'change');
  bindMeta('opt-placeholder-depth', 'placeholderMaxDepth', (v) => Math.max(0, Math.min(10, Number(v) || 0)));
  bindMeta('meta-target-card', 'targetCardPath');
  bindMeta('meta-notes', 'notes');

  // Add EJS rule / FE write target
  document.getElementById('btn-add-ejs-rule').addEventListener('click', () => {
    const leaves = collectFlatLeaves(state.blueprint.blocks).filter((l) => !l.isCollection);
    state.blueprint.ejsRules.push({
      id: createId('ejs'),
      path: leaves[0]?.dotPath || '世界.世界阶段',
      operator: '===',
      value: '',
      entryName: '新世界书条目',
      note: '',
    });
    refreshAll();
  });

  document.getElementById('btn-add-fe-target').addEventListener('click', () => {
    const leaves = collectFlatLeaves(state.blueprint.blocks).filter((l) => !l.isCollection && l.block.access !== 'readonly');
    state.blueprint.frontendWriteTargets.push({
      id: createId('fw'),
      path: leaves[0]?.dotPath || '主角.状态值.血量',
      sampleValue: leaves[0]?.block?.defaultValue ?? 100,
    });
    refreshAll();
  });

  // Doctor static audit buttons
  document.getElementById('btn-run-audit').addEventListener('click', runStaticAudit);
  document.getElementById('btn-fill-bad-sample').addEventListener('click', () => {
    document.getElementById('audit-update-block').value = `<UpdateVariable>\n<Analysis>HP drop</Analysis>\n<JSONPatch>\n[\n  { "op": "delta", "path": "/主角/编造出来的路径", "value": "-10" },\n  { "op": "replace", "path": "/世界/_科技树等级", "value": 99 }\n]\n`;
    document.getElementById('audit-zod-code').value = `export const Schema = z.object({\n  年龄: z.number(),\n  名字: z.string()\n});`;
    document.getElementById('audit-output-format').value = `<UpdateVariable>\n<Analysis>$(IN ENGLISH, no more than 80 words)\n</Analysis>\n<JSONPatch>[]</JSONPatch>\n</UpdateVariable>`;
    runStaticAudit();
    showToast('已填入典型翻车样例并自动体检');
  });
  document.getElementById('btn-fill-current-sample').addEventListener('click', () => {
    const leaves = collectFlatLeaves(state.blueprint.blocks).filter((l) => !l.isCollection && l.block.access !== 'readonly');
    const first = leaves[0];
    const sampleOp = first
      ? { op: 'replace', path: first.slashPath, value: first.block.defaultValue }
      : { op: 'replace', path: '/世界/当前时间', value: '第2日 清晨' };
    document.getElementById('audit-update-block').value = `<UpdateVariable>\n<Analysis>检查完毕，仅更新示例字段</Analysis>\n<JSONPatch>\n${JSON.stringify([sampleOp], null, 2)}\n</JSONPatch>\n</UpdateVariable>`;
    document.getElementById('audit-zod-code').value = state.artifacts.zodSchemaJs;
    document.getElementById('audit-output-format').value = state.artifacts.outputFormatEntry;
    runStaticAudit();
    showToast('已填入当前工坊生成物并完成体检');
  });
}

// =========================================================================
// Boot
// =========================================================================
renderPalette();
syncMetaInputsFromState();
syncThemeInputsFromState();
renderThemePresets();
renderButtonShapePicker();
bindGlobalEvents();
renderSymptomForm();
renderImportedCardBanner();
canvasDesigner = createCanvasDesigner({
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
});
canvasDesigner.init();
refreshAll();
refreshLocalCardList();
