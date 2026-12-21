// Pure ES module shared by Node & Browser for the Freeform Custom Game-UI Panel Designer.
// Enables building League of Legends Rune Pages, Equipment Bars, Skill Loadout Panels, RPG Paper-Dolls, etc.
// Zero external dependencies.

export const WIDGET_TYPES = {
  slot: { label: '符文/装备/技能槽', badge: '槽位', icon: '⬡', desc: '可绑定变量、放图标、点开选择器换符文/换装备' },
  bar: { label: '血条/能量条/环', badge: '进度条', icon: '▬', desc: '绑定数值变量，支持横条或圆形能量环' },
  button: { label: '交互操作按钮', badge: '按钮', icon: '🔘', desc: '点击直接写回 MVU（技能加点/消耗道具/切换值）' },
  text: { label: '文字/属性徽章', badge: '徽章', icon: '🔤', desc: '显示属性数值或自定义标题文本' },
  image: { label: '立绘/贴图/装饰图', badge: '图片', icon: '🖼️', desc: '导入透明 PNG 立绘、徽章或装饰框架' },
  list: { label: '动态列表/背包区', badge: '列表', icon: '📦', desc: '展示 z.record 动态背包/物品/人物' },
  box: { label: '分组底板/框体', badge: '底板', icon: '⬜', desc: '半透明装饰底框，用于划分符文树或装备区' },
};

export const WIDGET_SHAPES = {
  rounded: { label: '圆角矩形', css: 'border-radius: 10px;' },
  circle: { label: '圆形', css: 'border-radius: 50%;' },
  hexagon: { label: '六边形', css: 'clip-path: polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0% 50%); border-radius: 0;' },
  diamond: { label: '菱形', css: 'clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); border-radius: 0;' },
  shield: { label: '盾牌', css: 'clip-path: polygon(50% 0%, 96% 16%, 96% 62%, 50% 100%, 4% 62%, 4% 16%); border-radius: 0;' },
  square: { label: '直角方框', css: 'border-radius: 2px;' },
  free_image: { label: '透明无框纯图', css: 'background: transparent !important; border: none !important; box-shadow: none !important; border-radius: 0;' },
};

export const INTERACTION_MODES = {
  none: { label: '仅展示（点击无写回）' },
  pick_modal: { label: '点击弹出选择器（换符文/换装备/换技能）' },
  cycle_options: { label: '点击依次轮换选项' },
  delta: { label: '点击增减数值（如技能加点 +1 / 吃药 +30）' },
  set_value: { label: '点击设为指定值' },
  toggle_bool: { label: '点击切换布尔开关（是/否）' },
};

export const EDGE_STYLES = {
  straight: { label: '直线' },
  curve: { label: '柔和曲线' },
  elbow: { label: '折线阶梯' },
};

export const EDGE_UNLOCK_OPS = {
  always: { label: '始终点亮（纯装饰连接线）' },
  gte: { label: '起点数值 >= 指定值时解锁点亮' },
  eq: { label: '起点文本/选项等于指定值时点亮' },
  truthy: { label: '起点非空 / 已激活(>0 或 true)时点亮' },
};

export function normalizeEdge(e = {}) {
  return {
    id: String(e?.id || uid('edge')),
    from: String(e?.from || '').trim(),
    to: String(e?.to || '').trim(),
    style: EDGE_STYLES[e?.style] ? e.style : 'curve',
    color: String(e?.color || '#c89b3c').slice(0, 40),
    inactiveColor: String(e?.inactiveColor || 'rgba(148,163,184,0.34)').slice(0, 40),
    width: Math.round(clampNum(e?.width, 1, 8, 2.5) * 10) / 10,
    dashed: Boolean(e?.dashed),
    arrow: e?.arrow !== false,
    label: String(e?.label || '').slice(0, 24),
    unlockOp: EDGE_UNLOCK_OPS[e?.unlockOp] ? e.unlockOp : 'always',
    unlockValue: String(e?.unlockValue ?? '1').slice(0, 40),
    lockTarget: e?.lockTarget !== false, // if unlockOp !== 'always', lock downstream node until satisfied
  };
}

export function buildSvgEdgePath(fromW, toW, style = 'curve') {
  const x1 = Number(fromW.x) + Number(fromW.w) / 2;
  const y1 = Number(fromW.y) + Number(fromW.h) / 2;
  const x2 = Number(toW.x) + Number(toW.w) / 2;
  const y2 = Number(toW.y) + Number(toW.h) / 2;
  if (style === 'straight') {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  if (style === 'elbow') {
    const dy = Math.abs(y2 - y1);
    const dx = Math.abs(x2 - x1);
    if (dy >= dx) {
      const my = (y1 + y2) / 2;
      return `M ${x1} ${y1} L ${x1} ${my} L ${x2} ${my} L ${x2} ${y2}`;
    }
    const mx = (x1 + x2) / 2;
    return `M ${x1} ${y1} L ${mx} ${y1} L ${mx} ${y2} L ${x2} ${y2}`;
  }
  // Smooth bezier curve (vertical if mostly vertical, else horizontal)
  const dy = Math.abs(y2 - y1);
  const dx = Math.abs(x2 - x1);
  if (dy >= dx) {
    const cy = (y1 + y2) / 2;
    return `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`;
  }
  const cx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
}

export function evaluateEdgeActive(edge, widgetMap, getVal) {
  if (!edge || edge.unlockOp === 'always') return true;
  const src = widgetMap.get(edge.from);
  if (!src || !src.bindPath) return true;
  const val = getVal(src.bindPath);
  if (edge.unlockOp === 'gte') {
    const num = Number(val);
    const req = Number(edge.unlockValue);
    return Number.isFinite(num) && num !== -1 && num >= (Number.isFinite(req) ? req : 1);
  }
  if (edge.unlockOp === 'eq') {
    return String(val ?? '') === String(edge.unlockValue ?? '');
  }
  // truthy
  if (typeof val === 'number') return val > 0;
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim();
  return Boolean(s && s !== '0' && s !== '空槽' && s !== '未解锁' && s !== '待确定');
}

export function createBranchTreeSnippet(prefixName = '天赋') {
  const rId = uid('t_root');
  const lId = uid('t_l1');
  const mId = uid('t_m1');
  const kId = uid('t_r1');
  const llId = uid('t_l2');
  const lrId = uid('t_r2');
  const widgets = [
    normalizeWidget({ id: rId, type: 'slot', label: `${prefixName}核心`, x: 43, y: 8, w: 14, h: 19, shape: 'hexagon', borderColor: '#f5c542', action: { mode: 'delta', deltaValue: 1, toastText: '核心节点升级！' } }),
    normalizeWidget({ id: lId, type: 'slot', label: '左分支Ⅰ', x: 16, y: 39, w: 14, h: 19, shape: 'circle', borderColor: '#60a5fa', action: { mode: 'delta', deltaValue: 1 } }),
    normalizeWidget({ id: mId, type: 'slot', label: '中分支Ⅰ', x: 43, y: 39, w: 14, h: 19, shape: 'circle', borderColor: '#c89b3c', action: { mode: 'delta', deltaValue: 1 } }),
    normalizeWidget({ id: kId, type: 'slot', label: '右分支Ⅰ', x: 70, y: 39, w: 14, h: 19, shape: 'circle', borderColor: '#0ac8b9', action: { mode: 'delta', deltaValue: 1 } }),
    normalizeWidget({ id: llId, type: 'slot', label: '终极技·破军', x: 26, y: 72, w: 16, h: 20, shape: 'diamond', borderColor: '#f43f5e', action: { mode: 'delta', deltaValue: 1 } }),
    normalizeWidget({ id: lrId, type: 'slot', label: '终极技·圣盾', x: 58, y: 72, w: 16, h: 20, shape: 'shield', borderColor: '#34d399', action: { mode: 'delta', deltaValue: 1 } }),
  ];
  const edges = [
    normalizeEdge({ from: rId, to: lId, style: 'curve', color: '#60a5fa', unlockOp: 'gte', unlockValue: '1' }),
    normalizeEdge({ from: rId, to: mId, style: 'straight', color: '#f5c542', unlockOp: 'gte', unlockValue: '1' }),
    normalizeEdge({ from: rId, to: kId, style: 'curve', color: '#0ac8b9', unlockOp: 'gte', unlockValue: '1' }),
    normalizeEdge({ from: lId, to: llId, style: 'curve', color: '#f43f5e', unlockOp: 'gte', unlockValue: '1' }),
    normalizeEdge({ from: mId, to: llId, style: 'curve', color: '#f43f5e', unlockOp: 'gte', unlockValue: '1', dashed: true }),
    normalizeEdge({ from: kId, to: lrId, style: 'curve', color: '#34d399', unlockOp: 'gte', unlockValue: '1' }),
  ];
  return { widgets, edges };
}

function uid(prefix = 'w') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function cleanImg(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (/^https?:\/\/[^\s"'<>`]+$/i.test(s)) return s;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  return '';
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeWidget(w = {}) {
  const type = WIDGET_TYPES[w?.type] ? w.type : 'slot';
  const shape = WIDGET_SHAPES[w?.shape] ? w.shape : type === 'slot' ? 'circle' : 'rounded';
  const actionIn = w?.action && typeof w.action === 'object' ? w.action : {};
  const actionMode = INTERACTION_MODES[actionIn.mode] ? actionIn.mode : 'none';
  const options = Array.isArray(actionIn.options)
    ? actionIn.options.map((x) => String(x).trim()).filter(Boolean)
    : String(actionIn.options || '')
        .split(/[,，\n]/)
        .map((x) => x.trim())
        .filter(Boolean);

  const rawIconMap = w?.optionIcons && typeof w.optionIcons === 'object' ? w.optionIcons : {};
  const optionIcons = {};
  for (const [k, v] of Object.entries(rawIconMap)) {
    const clean = cleanImg(v);
    if (k && clean) optionIcons[k] = clean;
  }

  return {
    id: String(w?.id || uid('w')),
    type,
    label: String(w?.label ?? WIDGET_TYPES[type].label).slice(0, 40),
    subLabel: String(w?.subLabel ?? '').slice(0, 40),
    x: Math.round(clampNum(w?.x, 0, 96, 10) * 10) / 10,
    y: Math.round(clampNum(w?.y, 0, 96, 10) * 10) / 10,
    w: Math.round(clampNum(w?.w, 4, 100, type === 'slot' ? 14 : type === 'box' ? 40 : 24) * 10) / 10,
    h: Math.round(clampNum(w?.h, 4, 100, type === 'slot' ? 20 : type === 'bar' ? 10 : type === 'box' ? 50 : 12) * 10) / 10,
    zIndex: Math.round(clampNum(w?.zIndex, 0, 50, type === 'box' ? 1 : 5)),
    bindPath: String(w?.bindPath || '').trim(),
    shape,
    bgColor: String(w?.bgColor || (type === 'box' ? 'rgba(15, 22, 36, 0.72)' : 'rgba(20, 28, 44, 0.88)')).slice(0, 60),
    borderColor: String(w?.borderColor || (type === 'slot' ? '#c89b3c' : 'rgba(200, 155, 60, 0.45)')).slice(0, 60),
    textColor: String(w?.textColor || '#f0e6d2').slice(0, 40),
    accentColor: String(w?.accentColor || '#c89b3c').slice(0, 40),
    accentColor2: String(w?.accentColor2 || '#0ac8b9').slice(0, 40),
    fontSize: Math.round(clampNum(w?.fontSize, 9, 32, 12)),
    opacity: Math.round(clampNum(w?.opacity, 10, 100, 100)),
    image: cleanImg(w?.image),
    imageFit: w?.imageFit === 'contain' ? 'contain' : 'cover',
    optionIcons,
    // Type-specific fields
    min: w?.min === '' || w?.min == null ? 0 : Number(w.min) || 0,
    max: w?.max === '' || w?.max == null ? 100 : Number(w.max) || 100,
    barStyle: w?.barStyle === 'ring' ? 'ring' : 'horizontal',
    prefix: String(w?.prefix || '').slice(0, 20),
    suffix: String(w?.suffix || '').slice(0, 20),
    staticText: String(w?.staticText || '').slice(0, 120),
    align: ['left', 'center', 'right'].includes(w?.align) ? w.align : 'center',
    emptyText: String(w?.emptyText || '空槽').slice(0, 20),
    listLayout: w?.listLayout === 'grid' ? 'grid' : 'cards',
    action: {
      mode: actionMode,
      options,
      deltaValue: Number.isFinite(Number(actionIn.deltaValue)) ? Number(actionIn.deltaValue) : 1,
      setValue: String(actionIn.setValue ?? ''),
      costPath: String(actionIn.costPath || '').trim(),
      costDelta: Number.isFinite(Number(actionIn.costDelta)) ? Number(actionIn.costDelta) : 0,
      toastText: String(actionIn.toastText || '').slice(0, 40),
    },
  };
}

export function normalizePage(p = {}, idx = 0) {
  const widgets = Array.isArray(p?.widgets) ? p.widgets.map(normalizeWidget) : [];
  const validIds = new Set(widgets.map((w) => w.id));
  const edges = Array.isArray(p?.edges)
    ? p.edges.map(normalizeEdge).filter((e) => e.from && e.to && e.from !== e.to && validIds.has(e.from) && validIds.has(e.to))
    : [];
  return {
    id: String(p?.id || uid('page')),
    name: String(p?.name || `页面 ${idx + 1}`).trim().slice(0, 24) || `页面 ${idx + 1}`,
    icon: String(p?.icon || '📌').slice(0, 4),
    bgImage: cleanImg(p?.bgImage),
    bgColor: String(p?.bgColor || '').slice(0, 40),
    bgDim: Math.round(clampNum(p?.bgDim, 0, 92, 48)),
    bgBlur: Math.round(clampNum(p?.bgBlur, 0, 20, 1)),
    widgets,
    edges,
  };
}

export function normalizeCustomPanel(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const pages = Array.isArray(raw.pages) && raw.pages.length > 0 ? raw.pages.map(normalizePage) : [];
  return {
    enabled: Boolean(raw.enabled),
    canvasWidth: Math.round(clampNum(raw.canvasWidth, 420, 960, 680)),
    canvasHeight: Math.round(clampNum(raw.canvasHeight, 280, 760, 430)),
    showPageTabs: raw.showPageTabs !== false,
    pages,
  };
}

export function createDefaultWidget(type, overrides = {}) {
  const defaults = {
    slot: { label: '新槽位', subLabel: '点击切换', w: 14, h: 21, shape: 'circle', borderColor: '#c89b3c', action: { mode: 'pick_modal', options: ['选项A', '选项B', '选项C'] } },
    bar: { label: '生命值', w: 34, h: 9, shape: 'rounded', min: 0, max: 100, accentColor: '#10b981', accentColor2: '#34d399', barStyle: 'horizontal' },
    button: { label: '＋ 技能加点', w: 18, h: 9, shape: 'rounded', bgColor: 'rgba(200, 155, 60, 0.24)', borderColor: '#c89b3c', action: { mode: 'delta', deltaValue: 1 } },
    text: { label: '属性', prefix: 'ATK ', w: 22, h: 9, shape: 'rounded', align: 'center', fontSize: 13 },
    image: { label: '装饰图片', w: 24, h: 42, shape: 'rounded', bgColor: 'rgba(15, 23, 42, 0.5)', borderColor: 'rgba(200, 155, 60, 0.4)' },
    list: { label: '随身背包', w: 42, h: 44, shape: 'rounded', listLayout: 'cards', emptyText: '暂无物品' },
    box: { label: '分区底板', w: 44, h: 78, zIndex: 1, shape: 'rounded', bgColor: 'rgba(12, 18, 30, 0.68)', borderColor: 'rgba(200, 155, 60, 0.35)' },
  };
  return normalizeWidget({
    id: uid('w'),
    type,
    x: 12,
    y: 14,
    ...(defaults[type] || defaults.slot),
    ...overrides,
  });
}

// =========================================================================
// Auto-Layout Existing MVU Blueprint Blocks onto a Custom Canvas
// =========================================================================
export function autoBuildCustomPanelFromBlueprint(blueprint) {
  const blocks = blueprint?.blocks || [];
  const pages = [];

  function flattenGroup(b, prefix = '') {
    const out = [];
    const key = String(b.name || '').replace(/^[_$]+/, '');
    const prefKey = b.access === 'readonly' ? `_${key}` : b.access === 'hidden' ? `$${key}` : key;
    const dot = prefix ? `${prefix}.${prefKey}` : prefKey;
    if (b.kind === 'group') {
      for (const c of b.children || []) out.push(...flattenGroup(c, dot));
    } else {
      out.push({ block: b, dotPath: dot });
    }
    return out;
  }

  for (const top of blocks) {
    if (top.showInStatusBar === false) continue;
    const items = flattenGroup(top, '');
    const widgets = [];
    let col = 0;
    let yCursor = 6;

    for (const item of items) {
      const b = item.block;
      if (b.kind === 'record' || b.kind === 'preaudit') {
        if (col !== 0) {
          col = 0;
          yCursor += 15;
        }
        widgets.push(
          normalizeWidget({
            id: uid('w'),
            type: 'list',
            label: b.name,
            x: 4,
            y: Math.min(62, yCursor),
            w: 92,
            h: 34,
            bindPath: item.dotPath,
            listLayout: 'grid',
          }),
        );
        yCursor += 38;
      } else if (b.kind === 'number' && b.min != null && b.max != null && b.max > b.min) {
        const x = col === 0 ? 4 : 52;
        widgets.push(
          normalizeWidget({
            id: uid('w'),
            type: 'bar',
            label: b.name,
            x,
            y: Math.min(84, yCursor),
            w: 44,
            h: 12,
            bindPath: item.dotPath,
            min: b.min,
            max: b.max,
          }),
        );
        col = col === 0 ? 1 : 0;
        if (col === 0) yCursor += 15;
      } else if (b.kind === 'enum') {
        const x = col === 0 ? 4 : 52;
        widgets.push(
          normalizeWidget({
            id: uid('w'),
            type: 'slot',
            label: b.name,
            subLabel: '点选切换',
            x,
            y: Math.min(76, yCursor),
            w: 44,
            h: 16,
            shape: 'rounded',
            bindPath: item.dotPath,
            action: { mode: 'pick_modal', options: b.options || [] },
          }),
        );
        col = col === 0 ? 1 : 0;
        if (col === 0) yCursor += 19;
      } else {
        const x = col === 0 ? 4 : 52;
        widgets.push(
          normalizeWidget({
            id: uid('w'),
            type: 'text',
            label: b.name,
            prefix: `${b.name}：`,
            x,
            y: Math.min(84, yCursor),
            w: 44,
            h: 11,
            align: 'left',
            bindPath: item.dotPath,
          }),
        );
        col = col === 0 ? 1 : 0;
        if (col === 0) yCursor += 14;
      }
    }

    pages.push(
      normalizePage({
        id: uid('page'),
        name: top.name,
        icon: top.kind === 'record' ? '🎒' : '📋',
        widgets,
      }),
    );
  }

  if (pages.length === 0) {
    pages.push(normalizePage({ name: '主面板', icon: '📋', widgets: [] }));
  }

  return normalizeCustomPanel({
    enabled: true,
    canvasWidth: 680,
    canvasHeight: 430,
    showPageTabs: true,
    pages,
  });
}

// =========================================================================
// Built-in Game UI Custom Panel Templates (LoL Suite, RPG Paper-Doll, Galgame)
// =========================================================================
export const CUSTOM_PANEL_TEMPLATES = {
  lol_suite: {
    label: '⚔️ 英雄联盟：符文页 + 装备栏 + 技能配置（3页可交互）',
    desc: '经典海克斯黑金风格：第1页主副系符文页（点槽弹窗换符文），第2页六神装+饰品装备栏，第3页P/Q/W/E/R技能加点与血蓝条！',
    recommendedTheme: {
      preset: 'gilded_fantasy',
      panelBg: '#091428',
      cardBg: '#0a1e33',
      textColor: '#f0e6d2',
      mutedColor: '#a09b8c',
      accent: '#c89b3c',
      accent2: '#0ac8b9',
      borderColor: 'rgba(200, 155, 60, 0.45)',
      radius: 8,
      fontPreset: 'serif',
      headerSubtitle: '海克斯战术终端 · 点击槽位实时改写 MVU 配置',
    },
    recommendedBlocks: [
      {
        id: 'lol_hero',
        kind: 'group',
        name: '英雄状态',
        children: [
          { id: 'lol_name', kind: 'text', name: '英雄名', defaultValue: '亚索', rule: '开局定值后不变' },
          { id: 'lol_lv', kind: 'number', name: '等级', defaultValue: 6, min: 1, max: 18, integer: true, rule: '击杀/兵线经验升级' },
          { id: 'lol_hp', kind: 'number', name: '生命值', defaultValue: 920, min: 0, max: 1200, integer: true, rule: '战斗扣血/回城回满' },
          { id: 'lol_mp', kind: 'number', name: '能量值', defaultValue: 100, min: 0, max: 100, integer: true, rule: '技能消耗/自动回复' },
          { id: 'lol_gold', kind: 'number', name: '金币', defaultValue: 2650, min: 0, max: 99999, integer: true, rule: '补刀/击杀/买装备变动' },
          { id: 'lol_sp', kind: 'number', name: '可用技能点', defaultValue: 2, min: 0, max: 18, integer: true, rule: '每次升级+1，加点扣1' },
        ],
      },
      {
        id: 'lol_runes',
        kind: 'group',
        name: '符文页',
        children: [
          { id: 'lr_tree1', kind: 'enum', name: '主系', options: ['精密', '主宰', '巫术', '坚决', '启迪'], defaultValue: '精密' },
          { id: 'lr_key', kind: 'enum', name: '基石符文', options: ['征服者', '致命节奏', '迅捷步法', '强攻', '电刑', '奥术彗星', '不灭之握'], defaultValue: '致命节奏' },
          { id: 'lr_p1', kind: 'enum', name: '主系一行', options: ['凯旋', '过量治疗', '气定神闲', '恶意中伤'], defaultValue: '凯旋' },
          { id: 'lr_p2', kind: 'enum', name: '主系二行', options: ['传说:欢欣', '传说:韧性', '传说:血统'], defaultValue: '传说:欢欣' },
          { id: 'lr_p3', kind: 'enum', name: '主系三行', options: ['致命一击', '砍倒', '坚毅不倒'], defaultValue: '坚毅不倒' },
          { id: 'lr_tree2', kind: 'enum', name: '副系', options: ['坚决', '主宰', '巫术', '启迪', '精密'], defaultValue: '坚决' },
          { id: 'lr_s1', kind: 'enum', name: '副系槽1', options: ['骸骨镀层', '复苏之风', '爆破', '血之滋味'], defaultValue: '骸骨镀层' },
          { id: 'lr_s2', kind: 'enum', name: '副系槽2', options: ['过度生长', '坚定', '寻宝猎人', '焦灼'], defaultValue: '过度生长' },
          { id: 'lr_sh1', kind: 'enum', name: '进攻碎片', options: ['+10%攻速', '+9适应之力', '+8技能急速'], defaultValue: '+10%攻速' },
          { id: 'lr_sh2', kind: 'enum', name: '灵活碎片', options: ['+9适应之力', '+2%移速', '+65生命值'], defaultValue: '+9适应之力' },
          { id: 'lr_sh3', kind: 'enum', name: '防御碎片', options: ['+65生命值', '+10%韧性', '+10~180成长生命'], defaultValue: '+65生命值' },
        ],
      },
      {
        id: 'lol_equip',
        kind: 'group',
        name: '装备栏',
        children: [
          { id: 'le_1', kind: 'enum', name: '装备槽1', options: ['空槽', '破败王者之刃', '海妖杀手', '无尽之刃', '不朽盾弓', '三相之力', '卢登的伙伴'], defaultValue: '破败王者之刃' },
          { id: 'le_2', kind: 'enum', name: '装备槽2', options: ['空槽', '无尽之刃', '饮血剑', '死亡之舞', '幻影之舞', '中娅沙漏', '灭世者的死亡之帽'], defaultValue: '无尽之刃' },
          { id: 'le_3', kind: 'enum', name: '装备槽3', options: ['空槽', '狂战士胫甲', '铁板靴', '水银之靴', '法师之靴', '明朗之靴'], defaultValue: '狂战士胫甲' },
          { id: 'le_4', kind: 'enum', name: '装备槽4', options: ['空槽', '不朽盾弓', '守护天使', '凡性的提醒', '斯特拉克的挑战护手', '莫雷洛秘典'], defaultValue: '不朽盾弓' },
          { id: 'le_5', kind: 'enum', name: '装备槽5', options: ['空槽', '死亡之舞', '智慧末刃', '玛莫提乌斯之噬', '兰顿之兆', '虚空之杖'], defaultValue: '空槽' },
          { id: 'le_6', kind: 'enum', name: '装备槽6', options: ['空槽', '多兰之刃', '守护天使', '控制守卫', '复用型药水'], defaultValue: '多兰之刃' },
          { id: 'le_trinket', kind: 'enum', name: '饰品', options: ['监视图腾', '神谕透镜', '远见改造'], defaultValue: '监视图腾' },
        ],
      },
      {
        id: 'lol_skills',
        kind: 'group',
        name: '技能配置',
        children: [
          { id: 'ls_p', kind: 'text', name: '被动', defaultValue: '浪客之道（双倍暴击/风盾）' },
          { id: 'ls_q', kind: 'number', name: 'Q等级', defaultValue: 3, min: 0, max: 5, integer: true, rule: '斩钢闪技能等级' },
          { id: 'ls_w', kind: 'number', name: 'W等级', defaultValue: 1, min: 0, max: 5, integer: true, rule: '风之障壁技能等级' },
          { id: 'ls_e', kind: 'number', name: 'E等级', defaultValue: 1, min: 0, max: 5, integer: true, rule: '踏前斩技能等级' },
          { id: 'ls_r', kind: 'number', name: 'R等级', defaultValue: 1, min: 0, max: 3, integer: true, rule: '狂风绝息斩大招等级' },
          { id: 'ls_d', kind: 'enum', name: '召唤师D', options: ['引燃', '传送', '虚弱', '治疗', '惩戒', '疾跑'], defaultValue: '引燃' },
          { id: 'ls_f', kind: 'enum', name: '召唤师F', options: ['闪现', '疾跑', '净化', '屏障'], defaultValue: '闪现' },
        ],
      },
    ],
    panel: normalizeCustomPanel({
      enabled: true,
      canvasWidth: 680,
      canvasHeight: 430,
      showPageTabs: true,
      pages: [
        {
          id: 'p_lol_runes',
          name: '符文页',
          icon: '✨',
          bgColor: '#091428',
          widgets: [
            // Left Primary Tree Frame
            { id: 'lr_box1', type: 'box', label: '主系符文路径', x: 3, y: 4, w: 46, h: 92, zIndex: 1, borderColor: 'rgba(200,155,60,0.55)', bgColor: 'rgba(10,25,47,0.78)' },
            { id: 'lr_w_t1', type: 'slot', label: '主系', subLabel: '点选换系', x: 18, y: 8, w: 16, h: 14, shape: 'hexagon', bindPath: '符文页.主系', borderColor: '#f0e6d2', action: { mode: 'pick_modal', options: ['精密', '主宰', '巫术', '坚决', '启迪'] } },
            { id: 'lr_w_key', type: 'slot', label: '基石符文', subLabel: '主基石', x: 15, y: 25, w: 22, h: 26, shape: 'circle', bindPath: '符文页.基石符文', borderColor: '#f5c542', accentColor: '#f5c542', fontSize: 13, action: { mode: 'pick_modal', options: ['征服者', '致命节奏', '迅捷步法', '强攻', '电刑', '奥术彗星', '不灭之握'] } },
            { id: 'lr_w_p1', type: 'slot', label: '一行', x: 6, y: 56, w: 13, h: 18, shape: 'circle', bindPath: '符文页.主系一行', action: { mode: 'pick_modal', options: ['凯旋', '过量治疗', '气定神闲', '恶意中伤'] } },
            { id: 'lr_w_p2', type: 'slot', label: '二行', x: 20, y: 56, w: 13, h: 18, shape: 'circle', bindPath: '符文页.主系二行', action: { mode: 'pick_modal', options: ['传说:欢欣', '传说:韧性', '传说:血统'] } },
            { id: 'lr_w_p3', type: 'slot', label: '三行', x: 34, y: 56, w: 13, h: 18, shape: 'circle', bindPath: '符文页.主系三行', action: { mode: 'pick_modal', options: ['致命一击', '砍倒', '坚毅不倒'] } },
            { id: 'lr_hint', type: 'text', label: '提示', staticText: '点击任意圆槽即可实时切换符文并写入 MVU', x: 6, y: 80, w: 40, h: 11, fontSize: 11, bgColor: 'rgba(200,155,60,0.12)', borderColor: 'rgba(200,155,60,0.3)' },

            // Right Secondary Tree + Stat Shards
            { id: 'lr_box2', type: 'box', label: '副系 & 属性碎片', x: 52, y: 4, w: 45, h: 92, zIndex: 1, borderColor: 'rgba(10,200,185,0.45)', bgColor: 'rgba(10,25,47,0.78)' },
            { id: 'lr_w_t2', type: 'slot', label: '副系', x: 67, y: 8, w: 15, h: 14, shape: 'hexagon', bindPath: '符文页.副系', borderColor: '#0ac8b9', action: { mode: 'pick_modal', options: ['坚决', '主宰', '巫术', '启迪', '精密'] } },
            { id: 'lr_w_s1', type: 'slot', label: '副系1', x: 57, y: 26, w: 15, h: 20, shape: 'circle', bindPath: '符文页.副系槽1', borderColor: '#0ac8b9', action: { mode: 'pick_modal', options: ['骸骨镀层', '复苏之风', '爆破', '血之滋味'] } },
            { id: 'lr_w_s2', type: 'slot', label: '副系2', x: 76, y: 26, w: 15, h: 20, shape: 'circle', bindPath: '符文页.副系槽2', borderColor: '#0ac8b9', action: { mode: 'pick_modal', options: ['过度生长', '坚定', '寻宝猎人', '焦灼'] } },
            { id: 'lr_w_sh1', type: 'slot', label: '进攻碎片', x: 55, y: 54, w: 39, h: 11, shape: 'rounded', bindPath: '符文页.进攻碎片', borderColor: '#c89b3c', action: { mode: 'cycle_options', options: ['+10%攻速', '+9适应之力', '+8技能急速'] } },
            { id: 'lr_w_sh2', type: 'slot', label: '灵活碎片', x: 55, y: 67, w: 39, h: 11, shape: 'rounded', bindPath: '符文页.灵活碎片', borderColor: '#c89b3c', action: { mode: 'cycle_options', options: ['+9适应之力', '+2%移速', '+65生命值'] } },
            { id: 'lr_w_sh3', type: 'slot', label: '防御碎片', x: 55, y: 80, w: 39, h: 11, shape: 'rounded', bindPath: '符文页.防御碎片', borderColor: '#c89b3c', action: { mode: 'cycle_options', options: ['+65生命值', '+10%韧性', '+10~180成长生命'] } },
          ],
          edges: [
            { id: 'le_r1', from: 'lr_w_t1', to: 'lr_w_key', style: 'straight', color: '#f5c542', width: 3, arrow: false, unlockOp: 'always' },
            { id: 'le_r2', from: 'lr_w_key', to: 'lr_w_p1', style: 'curve', color: '#c89b3c', width: 2.2, arrow: false, unlockOp: 'always' },
            { id: 'le_r3', from: 'lr_w_key', to: 'lr_w_p2', style: 'straight', color: '#c89b3c', width: 2.2, arrow: false, unlockOp: 'always' },
            { id: 'le_r4', from: 'lr_w_key', to: 'lr_w_p3', style: 'curve', color: '#c89b3c', width: 2.2, arrow: false, unlockOp: 'always' },
            { id: 'le_r5', from: 'lr_w_t2', to: 'lr_w_s1', style: 'curve', color: '#0ac8b9', width: 2.2, arrow: false, unlockOp: 'always' },
            { id: 'le_r6', from: 'lr_w_t2', to: 'lr_w_s2', style: 'curve', color: '#0ac8b9', width: 2.2, arrow: false, unlockOp: 'always' },
          ],
        },
        {
          id: 'p_lol_equip',
          name: '装备栏',
          icon: '⚔️',
          bgColor: '#091428',
          widgets: [
            { id: 'le_box', type: 'box', label: '英雄六神装配置', x: 3, y: 4, w: 94, h: 92, zIndex: 1, borderColor: 'rgba(200,155,60,0.5)' },
            { id: 'le_port', type: 'image', label: '英雄立绘', x: 6, y: 12, w: 22, h: 52, shape: 'rounded', borderColor: '#c89b3c' },
            { id: 'le_name', type: 'text', label: '英雄名', prefix: '英雄：', x: 6, y: 67, w: 22, h: 10, bindPath: '英雄状态.英雄名', fontSize: 13 },
            { id: 'le_gold', type: 'text', label: '金币', prefix: '💰 ', suffix: ' G', x: 6, y: 80, w: 22, h: 11, bindPath: '英雄状态.金币', textColor: '#f5c542', borderColor: '#f5c542', fontSize: 13 },

            // 6 Equipment Slots (3x2 grid) + Trinket
            { id: 'le_w1', type: 'slot', label: '槽位 1', x: 32, y: 14, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽1', action: { mode: 'pick_modal', options: ['空槽', '破败王者之刃', '海妖杀手', '无尽之刃', '不朽盾弓', '三相之力', '卢登的伙伴'] } },
            { id: 'le_w2', type: 'slot', label: '槽位 2', x: 52, y: 14, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽2', action: { mode: 'pick_modal', options: ['空槽', '无尽之刃', '饮血剑', '死亡之舞', '幻影之舞', '中娅沙漏', '灭世者的死亡之帽'] } },
            { id: 'le_w3', type: 'slot', label: '槽位 3', x: 72, y: 14, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽3', action: { mode: 'pick_modal', options: ['空槽', '狂战士胫甲', '铁板靴', '水银之靴', '法师之靴', '明朗之靴'] } },
            { id: 'le_w4', type: 'slot', label: '槽位 4', x: 32, y: 47, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽4', action: { mode: 'pick_modal', options: ['空槽', '不朽盾弓', '守护天使', '凡性的提醒', '斯特拉克的挑战护手', '莫雷洛秘典'] } },
            { id: 'le_w5', type: 'slot', label: '槽位 5', x: 52, y: 47, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽5', action: { mode: 'pick_modal', options: ['空槽', '死亡之舞', '智慧末刃', '玛莫提乌斯之噬', '兰顿之兆', '虚空之杖'] } },
            { id: 'le_w6', type: 'slot', label: '槽位 6', x: 72, y: 47, w: 18, h: 28, shape: 'rounded', bindPath: '装备栏.装备槽6', action: { mode: 'pick_modal', options: ['空槽', '多兰之刃', '守护天使', '控制守卫', '复用型药水'] } },

            { id: 'le_tr', type: 'slot', label: '饰品', x: 32, y: 79, w: 30, h: 12, shape: 'rounded', bindPath: '装备栏.饰品', borderColor: '#0ac8b9', action: { mode: 'cycle_options', options: ['监视图腾', '神谕透镜', '远见改造'] } },
            { id: 'le_buy', type: 'button', label: '回城补给 (HP回满)', x: 65, y: 79, w: 25, h: 12, bindPath: '英雄状态.生命值', action: { mode: 'set_value', setValue: '1200', toastText: '泉水回满状态！' } },
          ],
        },
        {
          id: 'p_lol_skills',
          name: '技能配置',
          icon: '⚡',
          bgColor: '#091428',
          widgets: [
            { id: 'ls_box', type: 'box', label: '英雄技能与召唤师技能', x: 3, y: 4, w: 94, h: 92, zIndex: 1, borderColor: 'rgba(10,200,185,0.45)' },
            { id: 'ls_lv', type: 'text', label: '等级', prefix: 'LV.', x: 6, y: 12, w: 14, h: 12, bindPath: '英雄状态.等级', textColor: '#f5c542', fontSize: 15 },
            { id: 'ls_sp', type: 'text', label: '技能点', prefix: '可分配点数：', x: 22, y: 12, w: 26, h: 12, bindPath: '英雄状态.可用技能点', textColor: '#0ac8b9', fontSize: 13 },
            { id: 'ls_hp', type: 'bar', label: '生命值', x: 52, y: 10, w: 42, h: 10, bindPath: '英雄状态.生命值', min: 0, max: 1200, accentColor: '#16a34a', accentColor2: '#4ade80' },
            { id: 'ls_mp', type: 'bar', label: '能量 / 法力', x: 52, y: 22, w: 42, h: 10, bindPath: '英雄状态.能量值', min: 0, max: 100, accentColor: '#0284c7', accentColor2: '#38bdf8' },

            // Passive + Q W E R Slots
            { id: 'ls_wp', type: 'slot', label: 'P 被动', x: 6, y: 36, w: 15, h: 24, shape: 'rounded', bindPath: '技能配置.被动', borderColor: '#94a3b8' },
            { id: 'ls_wq', type: 'slot', label: 'Q 斩钢闪', subLabel: '等级', x: 23, y: 36, w: 14, h: 24, shape: 'rounded', bindPath: '技能配置.Q等级', borderColor: '#c89b3c' },
            { id: 'ls_ww', type: 'slot', label: 'W 风之障壁', subLabel: '等级', x: 39, y: 36, w: 14, h: 24, shape: 'rounded', bindPath: '技能配置.W等级', borderColor: '#c89b3c' },
            { id: 'ls_we', type: 'slot', label: 'E 踏前斩', subLabel: '等级', x: 55, y: 36, w: 14, h: 24, shape: 'rounded', bindPath: '技能配置.E等级', borderColor: '#c89b3c' },
            { id: 'ls_wr', type: 'slot', label: 'R 绝息斩', subLabel: '大招', x: 71, y: 36, w: 14, h: 24, shape: 'hexagon', bindPath: '技能配置.R等级', borderColor: '#f59e0b' },

            // +1 Upgrade Buttons (delta +1 on skill & costPath -1 on 可用技能点!)
            { id: 'ls_bq', type: 'button', label: '▲ Q +1', x: 23, y: 63, w: 14, h: 10, bindPath: '技能配置.Q等级', action: { mode: 'delta', deltaValue: 1, costPath: '英雄状态.可用技能点', costDelta: -1, toastText: 'Q 技能升级！' } },
            { id: 'ls_bw', type: 'button', label: '▲ W +1', x: 39, y: 63, w: 14, h: 10, bindPath: '技能配置.W等级', action: { mode: 'delta', deltaValue: 1, costPath: '英雄状态.可用技能点', costDelta: -1, toastText: 'W 技能升级！' } },
            { id: 'ls_be', type: 'button', label: '▲ E +1', x: 55, y: 63, w: 14, h: 10, bindPath: '技能配置.E等级', action: { mode: 'delta', deltaValue: 1, costPath: '英雄状态.可用技能点', costDelta: -1, toastText: 'E 技能升级！' } },
            { id: 'ls_br', type: 'button', label: '▲ R +1', x: 71, y: 63, w: 14, h: 10, bindPath: '技能配置.R等级', action: { mode: 'delta', deltaValue: 1, costPath: '英雄状态.可用技能点', costDelta: -1, toastText: 'R 大招升级！' } },

            // Summoner Spells D & F
            { id: 'ls_wd', type: 'slot', label: 'D 召唤师', x: 87, y: 36, w: 8, h: 18, shape: 'square', bindPath: '技能配置.召唤师D', borderColor: '#ef4444', action: { mode: 'pick_modal', options: ['引燃', '传送', '虚弱', '治疗', '惩戒', '疾跑'] } },
            { id: 'ls_wf', type: 'slot', label: 'F 召唤师', x: 87, y: 56, w: 8, h: 18, shape: 'square', bindPath: '技能配置.召唤师F', borderColor: '#eab308', action: { mode: 'pick_modal', options: ['闪现', '疾跑', '净化', '屏障'] } },
            { id: 'ls_note', type: 'text', label: '说明', staticText: '点 ▲+1 自动升级技能并扣除可用技能点；点 D/F 槽可自由更换召唤师技能', x: 6, y: 79, w: 88, h: 11, fontSize: 11, bgColor: 'rgba(10,200,185,0.12)', borderColor: 'rgba(10,200,185,0.35)' },
          ],
        },
      ],
    }),
  },

  talent_tree: {
    label: '🌳 技能天赋分支树（前置解锁 + 发光连线）',
    desc: '经典 RPG/仙侠/科技三层分支树：先点亮上游节点才会自动点亮金色连线并解锁下游终极分支！',
    recommendedTheme: {
      preset: 'gilded_fantasy',
      panelBg: '#0b1020',
      cardBg: '#131b30',
      accent: '#f5c542',
      accent2: '#38bdf8',
      headerSubtitle: '点击节点升级解锁下游分支 · 未满足前置自动锁定',
    },
    recommendedBlocks: [
      {
        id: 'tt_res',
        kind: 'group',
        name: '天赋资源',
        children: [
          { id: 'tt_pts', kind: 'number', name: '可用天赋点', defaultValue: 5, min: 0, max: 99, integer: true, rule: '升级或任务获得，点亮天赋扣1' },
        ],
      },
      {
        id: 'tt_nodes',
        kind: 'group',
        name: '天赋树',
        children: [
          { id: 'tn_core', kind: 'number', name: '心法筑基', defaultValue: 1, min: 0, max: 3, integer: true, rule: '根基核心，>=1解锁左右分支' },
          { id: 'tn_sword', kind: 'number', name: '剑道分支', defaultValue: 1, min: 0, max: 3, integer: true, rule: '需心法筑基>=1' },
          { id: 'tn_spell', kind: 'number', name: '秘术分支', defaultValue: 0, min: 0, max: 3, integer: true, rule: '需心法筑基>=1' },
          { id: 'tn_guard', kind: 'number', name: '护体分支', defaultValue: 0, min: 0, max: 3, integer: true, rule: '需心法筑基>=1' },
          { id: 'tn_ult1', kind: 'number', name: '终极·斩天剑诀', defaultValue: 0, min: 0, max: 1, integer: true, rule: '需剑道分支>=2解锁' },
          { id: 'tn_ult2', kind: 'number', name: '终极·星穹结界', defaultValue: 0, min: 0, max: 1, integer: true, rule: '需秘术分支>=1且护体分支>=1解锁' },
        ],
      },
    ],
    panel: normalizeCustomPanel({
      enabled: true,
      canvasWidth: 680,
      canvasHeight: 430,
      showPageTabs: true,
      pages: [
        {
          id: 'p_talent_tree',
          name: '天赋分支树',
          icon: '🌳',
          bgColor: '#0b1020',
          widgets: [
            { id: 'tt_pts_txt', type: 'text', label: '点数', prefix: '✨ 可用天赋点：', x: 4, y: 5, w: 28, h: 10, bindPath: '天赋资源.可用天赋点', textColor: '#f5c542', borderColor: '#f5c542' },
            { id: 'tt_tip', type: 'text', label: '说明', staticText: '点节点升级(+1 扣点) · 满足前置连线自动变金解锁下游', x: 35, y: 5, w: 61, h: 10, fontSize: 11, bgColor: 'rgba(56,189,248,0.1)', borderColor: 'rgba(56,189,248,0.35)' },
            { id: 'w_tn_core', type: 'slot', label: '心法筑基', x: 42, y: 19, w: 16, h: 18, shape: 'hexagon', bindPath: '天赋树.心法筑基', borderColor: '#f5c542', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '心法筑基 +1！' } },
            { id: 'w_tn_sword', type: 'slot', label: '剑道分支', x: 14, y: 46, w: 16, h: 18, shape: 'circle', bindPath: '天赋树.剑道分支', borderColor: '#f97316', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '剑道分支 +1！' } },
            { id: 'w_tn_spell', type: 'slot', label: '秘术分支', x: 42, y: 46, w: 16, h: 18, shape: 'circle', bindPath: '天赋树.秘术分支', borderColor: '#a855f7', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '秘术分支 +1！' } },
            { id: 'w_tn_guard', type: 'slot', label: '护体分支', x: 70, y: 46, w: 16, h: 18, shape: 'circle', bindPath: '天赋树.护体分支', borderColor: '#10b981', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '护体分支 +1！' } },
            { id: 'w_tn_ult1', type: 'slot', label: '斩天剑诀(需剑道≥2)', x: 20, y: 74, w: 22, h: 20, shape: 'diamond', bindPath: '天赋树.终极·斩天剑诀', borderColor: '#ef4444', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '领悟终极·斩天剑诀！' } },
            { id: 'w_tn_ult2', type: 'slot', label: '星穹结界(需秘术+护体)', x: 56, y: 74, w: 24, h: 20, shape: 'shield', bindPath: '天赋树.终极·星穹结界', borderColor: '#38bdf8', action: { mode: 'delta', deltaValue: 1, costPath: '天赋资源.可用天赋点', costDelta: -1, toastText: '领悟终极·星穹结界！' } },
          ],
          edges: [
            { id: 'e_t1', from: 'w_tn_core', to: 'w_tn_sword', style: 'curve', color: '#f97316', width: 2.6, unlockOp: 'gte', unlockValue: '1' },
            { id: 'e_t2', from: 'w_tn_core', to: 'w_tn_spell', style: 'straight', color: '#a855f7', width: 2.6, unlockOp: 'gte', unlockValue: '1' },
            { id: 'e_t3', from: 'w_tn_core', to: 'w_tn_guard', style: 'curve', color: '#10b981', width: 2.6, unlockOp: 'gte', unlockValue: '1' },
            { id: 'e_t4', from: 'w_tn_sword', to: 'w_tn_ult1', style: 'elbow', color: '#ef4444', width: 2.8, unlockOp: 'gte', unlockValue: '2', label: '≥2' },
            { id: 'e_t5', from: 'w_tn_spell', to: 'w_tn_ult2', style: 'curve', color: '#38bdf8', width: 2.6, unlockOp: 'gte', unlockValue: '1', label: '≥1' },
            { id: 'e_t6', from: 'w_tn_guard', to: 'w_tn_ult2', style: 'curve', color: '#38bdf8', width: 2.6, unlockOp: 'gte', unlockValue: '1', label: '≥1' },
          ],
        },
      ],
    }),
  },

  rpg_doll: {
    label: '🛡️ RPG 角色纸娃娃装备页 + 动态背包',
    desc: '中央角色立绘 + 左右环绕武器/护甲/饰品槽位 + 血蓝条与喝药水按钮 + 第二页动态背包',
    recommendedTheme: {
      preset: 'gilded_fantasy',
      headerSubtitle: '角色装备与状态终端',
    },
    panel: normalizeCustomPanel({
      enabled: true,
      canvasWidth: 680,
      canvasHeight: 430,
      showPageTabs: true,
      pages: [
        {
          id: 'p_rpg_doll',
          name: '角色装备',
          icon: '🛡️',
          widgets: [
            { id: 'rd_center', type: 'image', label: '角色立绘（点我换图）', x: 35, y: 8, w: 30, h: 64, shape: 'rounded', borderColor: '#d4af37' },
            { id: 'rd_head', type: 'slot', label: '头部', x: 8, y: 10, w: 20, h: 20, shape: 'shield', bindPath: '主角.基本信息.姓名', action: { mode: 'pick_modal', options: ['无', '铁盔', '秘银冠冕', '兜帽'] } },
            { id: 'rd_wpn', type: 'slot', label: '主手武器', x: 8, y: 34, w: 20, h: 20, shape: 'diamond', bindPath: '主角.基本信息.冒险评级', action: { mode: 'pick_modal', options: ['铁剑', '秘银大剑', '魔导法杖', '双刃匕首'] } },
            { id: 'rd_acc', type: 'slot', label: '护符饰品', x: 8, y: 58, w: 20, h: 20, shape: 'circle', action: { mode: 'pick_modal', options: ['生命护符', '魔力指环', '幸运硬币'] } },
            { id: 'rd_hp', type: 'bar', label: '生命值', x: 69, y: 12, w: 27, h: 11, bindPath: '主角.状态值.血量', min: 0, max: 100, accentColor: '#ef4444', accentColor2: '#f97316' },
            { id: 'rd_mp', type: 'bar', label: '蓝量', x: 69, y: 26, w: 27, h: 11, bindPath: '主角.状态值.蓝量', min: 0, max: 100, accentColor: '#3b82f6', accentColor2: '#06b6d4' },
            { id: 'rd_sta', type: 'bar', label: '体力', x: 69, y: 40, w: 27, h: 11, bindPath: '主角.状态值.体力', min: 0, max: 100, accentColor: '#10b981', accentColor2: '#a3e635' },
            { id: 'rd_gold', type: 'text', label: '金币', prefix: '💰 金币：', x: 69, y: 55, w: 27, h: 10, bindPath: '主角.基本信息.金币', textColor: '#fcd34d' },
            { id: 'rd_heal', type: 'button', label: '🧪 喝治疗药水 (HP+25)', x: 69, y: 68, w: 27, h: 11, bindPath: '主角.状态值.血量', action: { mode: 'delta', deltaValue: 25, toastText: '恢复了 25 点血量！' } },
            { id: 'rd_loc', type: 'text', label: '地点', prefix: '📍 ', x: 8, y: 83, w: 88, h: 11, bindPath: '世界.当前地点', align: 'left' },
          ],
        },
        {
          id: 'p_rpg_bag',
          name: '物品与人物',
          icon: '🎒',
          widgets: [
            { id: 'rb_bag', type: 'list', label: '随身物品栏', x: 4, y: 6, w: 45, h: 88, bindPath: '主角.物品栏', listLayout: 'cards' },
            { id: 'rb_npc', type: 'list', label: '已结识人物', x: 51, y: 6, w: 45, h: 88, bindPath: '人物', listLayout: 'cards' },
          ],
        },
      ],
    }),
  },

  galgame_card: {
    label: '🌸 恋爱养成 / 好感能量环 + 换装互动页',
    desc: '左侧角色立绘 + 右侧好感圆环进度 + 情绪/服装点击切换，柔美纸笺画风',
    recommendedTheme: {
      preset: 'sakura_paper',
      headerSubtitle: '心动档案 · 实时好感监测',
    },
    panel: normalizeCustomPanel({
      enabled: true,
      canvasWidth: 680,
      canvasHeight: 400,
      showPageTabs: true,
      pages: [
        {
          id: 'p_gal_main',
          name: '角色档案',
          icon: '🌸',
          widgets: [
            { id: 'gm_img', type: 'image', label: '女主立绘（点我传图）', x: 4, y: 7, w: 32, h: 86, shape: 'rounded', borderColor: '#d96b7c' },
            { id: 'gm_ring', type: 'bar', label: '好感度', x: 40, y: 8, w: 24, h: 36, barStyle: 'ring', bindPath: '女主.好感度', min: 0, max: 100, accentColor: '#d96b7c', accentColor2: '#f2a384' },
            { id: 'gm_stage', type: 'slot', label: '关系阶段', x: 68, y: 8, w: 28, h: 18, shape: 'rounded', bindPath: '女主.关系阶段', borderColor: '#d96b7c', action: { mode: 'pick_modal', options: ['陌生', '熟悉', '暧昧', '恋人'] } },
            { id: 'gm_trust', type: 'bar', label: '信任度', x: 68, y: 30, w: 28, h: 14, bindPath: '女主.信任度', min: 0, max: 100, accentColor: '#f2a384', accentColor2: '#d96b7c' },
            { id: 'gm_mood', type: 'text', label: '情绪', prefix: '💭 情绪：', x: 40, y: 49, w: 56, h: 12, bindPath: '女主.当前情绪', align: 'left' },
            { id: 'gm_outfit', type: 'slot', label: '今日穿搭（点选换装）', x: 40, y: 64, w: 56, h: 14, shape: 'rounded', bindPath: '女主.当前穿着', action: { mode: 'pick_modal', options: ['校服外套配百褶裙', '米白针织毛衣', '碎花连衣裙', '居家睡衣'] } },
            { id: 'gm_gift', type: 'button', label: '🎁 送出小礼物 (好感+5)', x: 40, y: 81, w: 56, h: 12, bindPath: '女主.好感度', action: { mode: 'delta', deltaValue: 5, toastText: '好感度 +5！' } },
          ],
        },
      ],
    }),
  },
};

// =========================================================================
// Shared Runtime Renderer Generator (used by BOTH Floor/Floating Script & iframe HTML)
// =========================================================================
export function buildCustomPanelRuntimeCss(scopePrefix, th, cardBgRgba) {
  return `
${scopePrefix} .cp-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
${scopePrefix} .cp-tab {
  border: 1px solid ${th.borderColor};
  background: ${cardBgRgba};
  color: ${th.mutedColor};
  border-radius: ${Math.max(4, th.radius - 4)}px;
  padding: 4px 11px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
${scopePrefix} .cp-tab.active {
  color: ${th.textColor};
  border-color: ${th.accent};
  box-shadow: inset 0 -2px 0 ${th.accent};
}
${scopePrefix} .cp-stage {
  position: relative;
  width: 100%;
  aspect-ratio: var(--cp-aspect, 680 / 430);
  overflow: hidden;
  border-radius: ${Math.max(4, th.radius - 2)}px;
  border: 1px solid ${th.borderColor};
  background: rgba(8, 12, 22, 0.55);
}
${scopePrefix} .cp-page-bg { position: absolute; inset: 0; background-size: cover; background-position: center; pointer-events: none; z-index: 0; }
${scopePrefix} .cp-page-dim { position: absolute; inset: 0; pointer-events: none; z-index: 0; }
${scopePrefix} .cp-edges-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; overflow: visible; }
${scopePrefix} .cp-w.is-locked { opacity: 0.42 !important; filter: grayscale(0.75); cursor: not-allowed !important; }
${scopePrefix} .cp-w.is-locked::after { content: "🔒"; position: absolute; top: 3px; right: 4px; font-size: 11px; z-index: 4; }
${scopePrefix} .cp-w {
  position: absolute;
  box-sizing: border-box;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px;
  transition: transform 0.14s ease, box-shadow 0.14s ease, filter 0.14s ease;
}
${scopePrefix} .cp-w.is-interactive { cursor: pointer; }
${scopePrefix} .cp-w.is-interactive:hover { transform: scale(1.03); filter: brightness(1.1); box-shadow: 0 0 14px ${th.accent}55; }
${scopePrefix} .cp-w-slot-img { width: 100%; height: 100%; position: absolute; inset: 0; pointer-events: none; }
${scopePrefix} .cp-w-slot-overlay { position: relative; z-index: 2; text-align: center; padding: 2px 5px; border-radius: 6px; max-width: 96%; overflow: hidden; text-overflow: ellipsis; }
${scopePrefix} .cp-w-label { font-size: 10px; opacity: 0.78; line-height: 1.15; }
${scopePrefix} .cp-w-val { font-weight: 700; line-height: 1.25; word-break: break-word; }
${scopePrefix} .cp-bar-track { width: 100%; height: 7px; border-radius: 999px; background: rgba(128,128,128,0.24); overflow: hidden; margin-top: 3px; }
${scopePrefix} .cp-bar-fill { height: 100%; border-radius: 999px; transition: width 0.25s ease; }
${scopePrefix} .cp-ring { position: relative; width: 100%; height: 100%; display: grid; place-items: center; }
${scopePrefix} .cp-ring-circle { width: min(86%, 92px); aspect-ratio: 1 / 1; border-radius: 50%; display: grid; place-items: center; }
${scopePrefix} .cp-ring-inner { width: 76%; height: 76%; border-radius: 50%; background: ${th.panelBg}; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
${scopePrefix} .cp-list-body { width: 100%; flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
${scopePrefix} .cp-list-body.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(90px, 1fr)); gap: 5px; align-content: start; }
${scopePrefix} .cp-list-item { background: rgba(128,128,128,0.12); border: 1px solid ${th.borderColor}; border-radius: 6px; padding: 4px 6px; font-size: 11px; text-align: left; }
${scopePrefix} .cp-picker-pop {
  position: absolute;
  inset: 0;
  z-index: 60;
  background: rgba(6, 10, 18, 0.84);
  backdrop-filter: blur(6px);
  display: flex;
  flex-direction: column;
  padding: 12px;
  gap: 8px;
}
${scopePrefix} .cp-picker-head { display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: ${th.accent}; border-bottom: 1px solid ${th.borderColor}; padding-bottom: 6px; }
${scopePrefix} .cp-picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 7px; overflow-y: auto; flex: 1; align-content: start; }
${scopePrefix} .cp-picker-opt {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  padding: 8px 6px; border-radius: 8px; cursor: pointer;
  background: ${cardBgRgba}; color: ${th.textColor}; border: 1px solid ${th.borderColor};
  font-size: 12px; font-weight: 600;
}
${scopePrefix} .cp-picker-opt:hover, ${scopePrefix} .cp-picker-opt.selected { border-color: ${th.accent}; box-shadow: 0 0 10px ${th.accent}55; }
${scopePrefix} .cp-picker-opt img { width: 34px; height: 34px; object-fit: cover; border-radius: 6px; }
${scopePrefix} .cp-toast {
  position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%);
  z-index: 70; background: ${th.panelBg}; color: ${th.accent}; border: 1px solid ${th.accent};
  border-radius: 999px; padding: 3px 12px; font-size: 11.5px; font-weight: 600; pointer-events: none;
}`;
}

/**
 * Generates self-contained vanilla JS body for rendering & interacting with `CUSTOM_PANEL` inside SillyTavern.
 * Expects helper functions in scope: `mk(d, tag, cls, txt)`, `unwrap(v)`, `writeMvuPatch(msgId, dotPath, nextVal, costPath, costDelta)`.
 */
export function buildCustomPanelRuntimeJs(customPanel) {
  const cp = normalizeCustomPanel(customPanel);
  const shapesJson = JSON.stringify(
    Object.fromEntries(Object.entries(WIDGET_SHAPES).map(([k, v]) => [k, v.css])),
  );
  return `
const CUSTOM_PANEL = ${JSON.stringify(cp)};
const CP_SHAPES = ${shapesJson};

function cpGetByDot(obj, dotPath) {
  if (!dotPath || !obj || typeof obj !== 'object') return undefined;
  return String(dotPath).split('.').filter(Boolean).reduce((cur, k) => (cur == null ? undefined : unwrap(cur[k])), obj);
}

function cpShowToast(stage, text) {
  if (!text) return;
  const d = stage.ownerDocument;
  const old = stage.querySelector('.cp-toast');
  if (old) old.remove();
  const t = mk(d, 'div', 'cp-toast', text);
  stage.appendChild(t);
  setTimeout(() => { try { t.remove(); } catch {} }, 1800);
}

function cpRenderInto(d, container, stat, msgId, onMutated) {
  const pages = CUSTOM_PANEL.pages || [];
  if (!pages.length) return;
  let activeIdx = Number(container.dataset.cpPageIdx || 0);
  if (activeIdx >= pages.length) activeIdx = 0;

  container.textContent = '';

  if (CUSTOM_PANEL.showPageTabs && pages.length > 1) {
    const tabBar = mk(d, 'div', 'cp-tabs');
    pages.forEach((pg, idx) => {
      const btn = mk(d, 'button', 'cp-tab' + (idx === activeIdx ? ' active' : ''), (pg.icon ? pg.icon + ' ' : '') + pg.name);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        container.dataset.cpPageIdx = String(idx);
        cpRenderInto(d, container, stat, msgId, onMutated);
      });
      tabBar.appendChild(btn);
    });
    container.appendChild(tabBar);
  }

  const page = pages[activeIdx];
  const stage = mk(d, 'div', 'cp-stage');
  stage.style.setProperty('--cp-aspect', CUSTOM_PANEL.canvasWidth + ' / ' + CUSTOM_PANEL.canvasHeight);
  if (page.bgColor) stage.style.background = page.bgColor;

  if (page.bgImage) {
    const bg = mk(d, 'div', 'cp-page-bg');
    bg.style.backgroundImage = 'url(' + JSON.stringify(page.bgImage) + ')';
    bg.style.filter = 'blur(' + (page.bgBlur || 0) + 'px)';
    stage.appendChild(bg);
    const dim = mk(d, 'div', 'cp-page-dim');
    dim.style.background = 'rgba(0,0,0,' + ((page.bgDim || 0) / 100).toFixed(2) + ')';
    stage.appendChild(dim);
  }

  const sorted = (page.widgets || []).slice().sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
  const wMap = new Map(sorted.map((w) => [w.id, w]));

  const evalEdge = (edge) => {
    if (!edge || edge.unlockOp === 'always') return true;
    const src = wMap.get(edge.from);
    if (!src || !src.bindPath) return true;
    const val = cpGetByDot(stat, src.bindPath);
    if (edge.unlockOp === 'gte') {
      const n = Number(val), req = Number(edge.unlockValue);
      return Number.isFinite(n) && n !== -1 && n >= (Number.isFinite(req) ? req : 1);
    }
    if (edge.unlockOp === 'eq') return String(val ?? '') === String(edge.unlockValue ?? '');
    if (typeof val === 'number') return val > 0;
    if (typeof val === 'boolean') return val;
    const s = String(val ?? '').trim();
    return Boolean(s && s !== '0' && s !== '空槽' && s !== '未解锁' && s !== '待确定');
  };

  const lockedReasonMap = new Map();
  const edges = page.edges || [];
  if (edges.length > 0) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = d.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'cp-edges-svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');

    for (const e of edges) {
      const a = wMap.get(e.from);
      const b = wMap.get(e.to);
      if (!a || !b) continue;
      const active = evalEdge(e);
      if (!active && e.lockTarget && e.unlockOp !== 'always') {
        const msg = '需先满足前置「' + (a.label || a.bindPath) + (e.unlockOp === 'gte' ? ' ≥ ' + e.unlockValue : e.unlockOp === 'eq' ? ' = ' + e.unlockValue : ' 已解锁') + '」';
        lockedReasonMap.set(b.id, msg);
      }
      const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2;
      const x2 = b.x + b.w / 2, y2 = b.y + b.h / 2;
      let dStr;
      if (e.style === 'straight') dStr = 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2;
      else if (e.style === 'elbow') {
        if (Math.abs(y2 - y1) >= Math.abs(x2 - x1)) {
          const my = (y1 + y2) / 2;
          dStr = 'M ' + x1 + ' ' + y1 + ' L ' + x1 + ' ' + my + ' L ' + x2 + ' ' + my + ' L ' + x2 + ' ' + y2;
        } else {
          const mx = (x1 + x2) / 2;
          dStr = 'M ' + x1 + ' ' + y1 + ' L ' + mx + ' ' + y1 + ' L ' + mx + ' ' + y2 + ' L ' + x2 + ' ' + y2;
        }
      } else {
        if (Math.abs(y2 - y1) >= Math.abs(x2 - x1)) {
          const cy = (y1 + y2) / 2;
          dStr = 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + cy + ', ' + x2 + ' ' + cy + ', ' + x2 + ' ' + y2;
        } else {
          const cx = (x1 + x2) / 2;
          dStr = 'M ' + x1 + ' ' + y1 + ' C ' + cx + ' ' + y1 + ', ' + cx + ' ' + y2 + ', ' + x2 + ' ' + y2;
        }
      }
      const path = d.createElementNS(svgNS, 'path');
      path.setAttribute('d', dStr);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', active ? e.color : (e.inactiveColor || 'rgba(148,163,184,0.34)'));
      path.setAttribute('stroke-width', String(e.width || 2.5));
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      if (e.dashed || !active) path.setAttribute('stroke-dasharray', active ? '5 4' : '4 4');
      if (active) path.style.filter = 'drop-shadow(0 0 4px ' + e.color + ')';
      svg.appendChild(path);

      if (e.arrow) {
        const dot = d.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(x1 + (x2 - x1) * 0.78));
        dot.setAttribute('cy', String(y1 + (y2 - y1) * 0.78));
        dot.setAttribute('r', '0.9');
        dot.setAttribute('fill', active ? e.color : (e.inactiveColor || 'rgba(148,163,184,0.5)'));
        svg.appendChild(dot);
      }
    }
    stage.appendChild(svg);
  }

  const openPicker = (w, curVal) => {
    const old = stage.querySelector('.cp-picker-pop');
    if (old) old.remove();
    const pop = mk(d, 'div', 'cp-picker-pop');
    const hd = mk(d, 'div', 'cp-picker-head');
    hd.appendChild(mk(d, 'span', '', '选择 · ' + (w.label || w.bindPath)));
    const closeBtn = mk(d, 'button', 'cp-tab', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => pop.remove());
    hd.appendChild(closeBtn);
    pop.appendChild(hd);

    const grid = mk(d, 'div', 'cp-picker-grid');
    for (const opt of (w.action && w.action.options) || []) {
      const ob = mk(d, 'button', 'cp-picker-opt' + (String(curVal) === String(opt) ? ' selected' : ''));
      ob.type = 'button';
      const optImg = w.optionIcons && w.optionIcons[opt];
      if (optImg) {
        const im = d.createElement('img');
        im.src = optImg;
        im.alt = opt;
        ob.appendChild(im);
      }
      ob.appendChild(mk(d, 'span', '', opt));
      ob.addEventListener('click', async () => {
        pop.remove();
        await cpExecuteWrite(w, opt, stat, msgId, stage, onMutated);
      });
      grid.appendChild(ob);
    }
    pop.appendChild(grid);
    stage.appendChild(pop);
  };

  for (const w of sorted) {
    const el = mk(d, 'div', 'cp-w cp-type-' + w.type);
    el.style.cssText =
      'left:' + w.x + '%;top:' + w.y + '%;width:' + w.w + '%;height:' + w.h + '%;z-index:' + (w.zIndex || 5) + ';' +
      'background:' + w.bgColor + ';border:1px solid ' + w.borderColor + ';color:' + w.textColor + ';' +
      'font-size:' + w.fontSize + 'px;opacity:' + ((w.opacity ?? 100) / 100) + ';' + (CP_SHAPES[w.shape] || '');

    const rawVal = w.bindPath ? cpGetByDot(stat, w.bindPath) : undefined;
    const isPending = rawVal === -1 || rawVal === '' || rawVal === null || rawVal === undefined;
    const displayVal = isPending ? (w.staticText || w.emptyText || '待确定') : String(rawVal);

    if (w.type === 'box') {
      el.style.justifyContent = 'flex-start';
      el.style.alignItems = 'flex-start';
      el.style.padding = '6px 9px';
      if (w.label) el.appendChild(mk(d, 'div', 'cp-w-label', w.label));
    } else if (w.type === 'image') {
      const imgSrc = (w.optionIcons && w.optionIcons[displayVal]) || w.image;
      if (imgSrc) {
        const im = d.createElement('img');
        im.className = 'cp-w-slot-img';
        im.src = imgSrc;
        im.style.objectFit = w.imageFit || 'cover';
        el.appendChild(im);
      } else {
        el.appendChild(mk(d, 'div', 'cp-w-label', w.label || '图片位'));
      }
    } else if (w.type === 'bar') {
      const num = Number(rawVal);
      const safe = Number.isFinite(num) && rawVal !== -1 ? num : w.min;
      const pct = w.max > w.min ? Math.max(0, Math.min(100, ((safe - w.min) / (w.max - w.min)) * 100)) : 0;
      if (w.barStyle === 'ring') {
        el.style.background = 'transparent';
        el.style.border = 'none';
        const ring = mk(d, 'div', 'cp-ring');
        const circle = mk(d, 'div', 'cp-ring-circle');
        circle.style.background = 'conic-gradient(' + w.accentColor + ' ' + pct.toFixed(1) + '%, rgba(128,128,128,0.22) 0)';
        const inn = mk(d, 'div', 'cp-ring-inner');
        inn.appendChild(mk(d, 'div', 'cp-w-label', w.label));
        inn.appendChild(mk(d, 'div', 'cp-w-val', isPending ? '待确定' : String(safe)));
        circle.appendChild(inn);
        ring.appendChild(circle);
        el.appendChild(ring);
      } else {
        el.style.alignItems = 'stretch';
        el.style.padding = '4px 8px';
        const top = mk(d, 'div', '');
        top.style.cssText = 'display:flex;justify-content:space-between;width:100%;font-size:11px;';
        top.appendChild(mk(d, 'span', '', w.label));
        top.appendChild(mk(d, 'span', '', isPending ? '待确定' : safe + ' / ' + w.max));
        const track = mk(d, 'div', 'cp-bar-track');
        const fill = mk(d, 'div', 'cp-bar-fill');
        fill.style.width = pct.toFixed(1) + '%';
        fill.style.background = 'linear-gradient(90deg,' + w.accentColor + ',' + w.accentColor2 + ')';
        track.appendChild(fill);
        el.appendChild(top);
        el.appendChild(track);
      }
    } else if (w.type === 'list') {
      el.style.justifyContent = 'flex-start';
      el.style.alignItems = 'stretch';
      el.style.padding = '7px 9px';
      el.appendChild(mk(d, 'div', 'cp-w-val', w.label));
      const body = mk(d, 'div', 'cp-list-body ' + (w.listLayout || 'cards'));
      const rec = rawVal && typeof rawVal === 'object' ? rawVal : {};
      const keys = Object.keys(rec);
      if (!keys.length) {
        body.appendChild(mk(d, 'div', 'cp-w-label', w.emptyText || '暂无记录'));
      } else {
        for (const k of keys) {
          const item = mk(d, 'div', 'cp-list-item');
          const iv = unwrap(rec[k]);
          const title = mk(d, 'div', 'cp-w-val', k);
          title.style.fontSize = '11.5px';
          item.appendChild(title);
          if (iv && typeof iv === 'object') {
            const summary = Object.entries(iv).map(([sk, sv]) => sk + ':' + unwrap(sv)).slice(0, 3).join(' · ');
            if (summary) item.appendChild(mk(d, 'div', 'cp-w-label', summary));
          } else if (iv != null) {
            item.appendChild(mk(d, 'div', 'cp-w-label', String(iv)));
          }
          body.appendChild(item);
        }
      }
      el.appendChild(body);
    } else if (w.type === 'text') {
      el.style.alignItems = w.align === 'left' ? 'flex-start' : w.align === 'right' ? 'flex-end' : 'center';
      el.style.padding = '4px 8px';
      const txt = w.bindPath ? (w.prefix || '') + displayVal + (w.suffix || '') : (w.staticText || w.label);
      el.appendChild(mk(d, 'div', 'cp-w-val', txt));
    } else if (w.type === 'button') {
      const btnImg = w.image;
      if (btnImg) {
        const im = d.createElement('img');
        im.className = 'cp-w-slot-img';
        im.src = btnImg;
        im.style.objectFit = w.imageFit || 'contain';
        el.appendChild(im);
      }
      const ov = mk(d, 'div', 'cp-w-slot-overlay');
      ov.appendChild(mk(d, 'div', 'cp-w-val', w.label));
      el.appendChild(ov);
    } else {
      // slot
      const slotImg = (w.optionIcons && w.optionIcons[displayVal]) || w.image;
      if (slotImg) {
        const im = d.createElement('img');
        im.className = 'cp-w-slot-img';
        im.src = slotImg;
        im.style.objectFit = w.imageFit || 'cover';
        el.appendChild(im);
      }
      const ov = mk(d, 'div', 'cp-w-slot-overlay');
      if (slotImg) ov.style.background = 'rgba(0,0,0,0.58)';
      if (w.label) ov.appendChild(mk(d, 'div', 'cp-w-label', w.label));
      ov.appendChild(mk(d, 'div', 'cp-w-val', displayVal));
      el.appendChild(ov);
    }

    const lockReason = lockedReasonMap.get(w.id);
    if (lockReason) {
      el.classList.add('is-locked');
      el.title = lockReason;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        cpShowToast(stage, lockReason);
      });
    } else {
      const mode = w.action && w.action.mode ? w.action.mode : 'none';
      if (mode !== 'none' && w.bindPath) {
        el.classList.add('is-interactive');
        el.title = (w.label || '') + '（点击交互写入 MVU）';
        el.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          if (mode === 'pick_modal' && w.action.options && w.action.options.length > 0) {
            openPicker(w, rawVal);
          } else if (mode === 'cycle_options' && w.action.options && w.action.options.length > 0) {
            const idx = w.action.options.indexOf(String(rawVal));
            const next = w.action.options[(idx + 1) % w.action.options.length];
            await cpExecuteWrite(w, next, stat, msgId, stage, onMutated);
          } else if (mode === 'delta') {
            const baseNum = Number.isFinite(Number(rawVal)) && rawVal !== -1 ? Number(rawVal) : 0;
            await cpExecuteWrite(w, baseNum + (Number(w.action.deltaValue) || 0), stat, msgId, stage, onMutated);
          } else if (mode === 'set_value') {
            const sv = w.action.setValue;
            const parsed = sv !== '' && Number.isFinite(Number(sv)) ? Number(sv) : sv;
            await cpExecuteWrite(w, parsed, stat, msgId, stage, onMutated);
          } else if (mode === 'toggle_bool') {
            await cpExecuteWrite(w, !Boolean(rawVal), stat, msgId, stage, onMutated);
          }
        });
      }
    }

    stage.appendChild(el);
  }

  container.appendChild(stage);
}

async function cpExecuteWrite(w, nextVal, stat, msgId, stage, onMutated) {
  try {
    const p = window.parent || window;
    if (!p.Mvu || typeof p.Mvu.getMvuData !== 'function' || typeof p.Mvu.replaceMvuData !== 'function') {
      cpShowToast(stage, 'MVU 写回接口未就绪');
      return;
    }
    const targetId = msgId === undefined || msgId === null ? -1 : msgId;
    const data = p.Mvu.getMvuData({ type: 'message', message_id: targetId });
    if (!data || !data.stat_data) {
      cpShowToast(stage, '未找到 stat_data');
      return;
    }
    if (w.action && w.action.costPath && w.action.costDelta) {
      const curCost = Number(cpGetByDot(data.stat_data, w.action.costPath));
      if (w.action.costDelta < 0 && (!Number.isFinite(curCost) || curCost + w.action.costDelta < 0)) {
        cpShowToast(stage, '点数/资源不足！');
        return;
      }
      _.set(data.stat_data, w.action.costPath, (Number.isFinite(curCost) ? curCost : 0) + w.action.costDelta);
    }
    _.set(data.stat_data, w.bindPath, nextVal);
    await p.Mvu.replaceMvuData(data, { type: 'message', message_id: targetId });
    cpShowToast(stage, (w.action && w.action.toastText) || ('已更新：' + nextVal));
    if (typeof onMutated === 'function') onMutated();
  } catch (err) {
    cpShowToast(stage, '写入失败：' + (err && err.message ? err.message : String(err)));
  }
}
`;
}
