// Pure ES module shared by both Node (studio.mjs / tests) and Browser (app.js).
// Zero external dependencies.
import {
  buildCustomPanelRuntimeCss,
  buildCustomPanelRuntimeJs,
  normalizeCustomPanel,
} from './custom-panel.mjs';

export const SCHEMA_VERSION = 1;

export const CDN_HOSTS = {
  testingcf: {
    label: 'testingcf（默认主力）',
    mvuBundle: 'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js',
    mvuZod: 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js',
  },
  fastly: {
    label: 'fastly（防抽风备用）',
    mvuBundle: 'https://fastly.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js',
    mvuZod: 'https://fastly.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js',
  },
};

export const BLOCK_KINDS = {
  group: { label: '分组容器', badge: '分组', color: '#f59e0b', desc: '用来归类子积木（如 世界 / 主角 / 状态值）' },
  text: { label: '文字积木', badge: '文字', color: '#3b82f6', desc: '文本信息（姓名、时间、地点、状态描述等）' },
  number: { label: '数值/血条', badge: '数值', color: '#10b981', desc: '自动限幅数字（血量、好感度、金币、等级）' },
  enum: { label: '固定选项', badge: '选项', color: '#a855f7', desc: '只能在预设几个词里挑（性别、阶段、评级）' },
  boolean: { label: '布尔开关', badge: '开关', color: '#eab308', desc: '是/否标记（是否解锁、是否在场、已触发）' },
  record: { label: '动态列表', badge: '列表', color: '#ef4444', desc: '可随时增删的图鉴/背包/NPC/任务表' },
  preaudit: { label: '预审核队列', badge: '预审', color: '#06b6d4', desc: '前端提交自定义内容，AI 审核后入正式表' },
};

export const THEME_PRESETS = {
  cyber_night: {
    label: '深邃夜色（默认暗黑毛玻璃）',
    panelBg: '#11141c',
    cardBg: '#181d29',
    textColor: '#e8ecf5',
    mutedColor: '#94a3b8',
    accent: '#60a5fa',
    accent2: '#34d399',
    borderColor: 'rgba(255,255,255,0.12)',
    radius: 12,
    cardOpacity: 82,
    bgDim: 55,
    bgBlur: 2,
    fontPreset: 'sans',
  },
  sakura_paper: {
    label: '温柔纸笺（暖白宣纸 × 绯樱）',
    panelBg: '#fbf6f0',
    cardBg: '#ffffff',
    textColor: '#3b2c2a',
    mutedColor: '#8c726d',
    accent: '#d96b7c',
    accent2: '#f2a384',
    borderColor: 'rgba(180,120,110,0.25)',
    radius: 14,
    cardOpacity: 88,
    bgDim: 22,
    bgBlur: 2,
    fontPreset: 'serif',
  },
  gilded_fantasy: {
    label: '暗金手记（黑曜石 × 复古烫金）',
    panelBg: '#14110f',
    cardBg: '#1e1915',
    textColor: '#f3e7d3',
    mutedColor: '#b5a284',
    accent: '#d4af37',
    accent2: '#e67e22',
    borderColor: 'rgba(212,175,55,0.34)',
    radius: 10,
    cardOpacity: 84,
    bgDim: 62,
    bgBlur: 2,
    fontPreset: 'serif',
  },
  jade_scroll: {
    label: '青玉仙侠（墨翠 × 月白宣绢）',
    panelBg: '#0f1c1a',
    cardBg: '#162825',
    textColor: '#e6f4ef',
    mutedColor: '#8eb8ad',
    accent: '#2dd4bf',
    accent2: '#a3e635',
    borderColor: 'rgba(45,212,191,0.28)',
    radius: 10,
    cardOpacity: 82,
    bgDim: 58,
    bgBlur: 2,
    fontPreset: 'serif',
  },
  neon_hud: {
    label: '赛博终端（荧光青 × 品红 HUD）',
    panelBg: '#080c16',
    cardBg: '#0f172a',
    textColor: '#e2f1ff',
    mutedColor: '#7dd3fc',
    accent: '#00e5ff',
    accent2: '#ff2e93',
    borderColor: 'rgba(0,229,255,0.38)',
    radius: 6,
    cardOpacity: 78,
    bgDim: 68,
    bgBlur: 1,
    fontPreset: 'mono',
  },
  crimson_noir: {
    label: '猩红剧场（丝绒暗红 × 象牙白）',
    panelBg: '#180d11',
    cardBg: '#26141a',
    textColor: '#f8ecee',
    mutedColor: '#c99ba4',
    accent: '#f43f5e',
    accent2: '#fbbf24',
    borderColor: 'rgba(244,63,94,0.34)',
    radius: 12,
    cardOpacity: 82,
    bgDim: 60,
    bgBlur: 2,
    fontPreset: 'serif',
  },
};

export const FONT_FAMILIES = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: '"Songti SC", "Noto Serif SC", "Source Han Serif CN", "SimSun", Georgia, serif',
  mono: '"Cascadia Code", "Fira Code", Consolas, "PingFang SC", monospace',
};

export const PANEL_MODES = {
  inline_bottom: { label: '楼底内嵌展开（咩卡经典）', desc: '嵌在每条 AI 回复正文下方，可点按钮折叠/展开' },
  floating_popup: { label: '贴近按钮悬浮卡片', desc: '点击悬浮按钮在按钮附近弹出状态栏卡片' },
  center_modal: { label: '屏幕居中弹窗（带遮罩）', desc: '点击按钮弹出居中大气面板，点击遮罩关闭' },
  side_drawer: { label: '右侧滑出抽屉', desc: '点击按钮从屏幕右侧滑出全高状态栏抽屉' },
};

export const BUTTON_POSITIONS = {
  inline_left: { label: '楼底居左', floating: false },
  inline_center: { label: '楼底居中', floating: false },
  inline_right: { label: '楼底居右', floating: false },
  bottom_right: { label: '屏幕右下角（悬浮）', floating: true },
  bottom_left: { label: '屏幕左下角（悬浮）', floating: true },
  top_right: { label: '屏幕右上角（悬浮）', floating: true },
  top_left: { label: '屏幕左上角（悬浮）', floating: true },
  right_middle: { label: '屏幕右侧边（悬浮）', floating: true },
  left_middle: { label: '屏幕左侧边（悬浮）', floating: true },
};

export const BUTTON_SHAPES = {
  pill: { label: '胶囊横条', css: 'border-radius: 999px; padding: 0 14px;' },
  circle: { label: '圆形徽章', css: 'border-radius: 50%; padding: 0;' },
  rounded_square: { label: '圆角方形', css: 'border-radius: 14px; padding: 0;' },
  sharp: { label: '利落直角', css: 'border-radius: 3px; padding: 0 12px;' },
  diamond: { label: '菱形徽章', css: 'clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); border-radius: 0; padding: 0;' },
  hexagon: { label: '六边形勋章', css: 'clip-path: polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0% 50%); border-radius: 0; padding: 0;' },
  shield: { label: '盾牌纹章', css: 'clip-path: polygon(50% 0%, 96% 16%, 96% 62%, 50% 100%, 4% 62%, 4% 16%); border-radius: 0; padding: 0;' },
  free_image: { label: '透明异形纯图（无框）', css: 'background: transparent !important; border: none !important; box-shadow: none !important; border-radius: 0; padding: 0; overflow: visible;' },
};

export const BUTTON_ANIMS = {
  none: { label: '静止（仅悬停微亮）' },
  float: { label: '轻柔漂浮' },
  pulse: { label: '光晕呼吸' },
  bounce: { label: '悬停弹跳' },
};

function hexToRgba(hex, alpha = 1) {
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

function sanitizeImageSource(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (/^https?:\/\/[^\s"'<>`]+$/i.test(s)) return s;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  return '';
}

function sanitizeCssHex(val, fallback) {
  const s = String(val || '').trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : fallback;
}

function safeCssUrlLiteral(url) {
  return JSON.stringify(url);
}

export function normalizeTheme(themeIn) {
  const raw = themeIn && typeof themeIn === 'object' ? themeIn : {};
  const presetKey = THEME_PRESETS[raw.preset] ? raw.preset : 'cyber_night';
  const base = THEME_PRESETS[presetKey];
  return {
    preset: presetKey,
    panelBg: sanitizeCssHex(raw.panelBg, base.panelBg),
    cardBg: sanitizeCssHex(raw.cardBg, base.cardBg),
    textColor: sanitizeCssHex(raw.textColor, base.textColor),
    mutedColor: sanitizeCssHex(raw.mutedColor, base.mutedColor),
    accent: sanitizeCssHex(raw.accent, base.accent),
    accent2: sanitizeCssHex(raw.accent2, base.accent2),
    borderColor: String(raw.borderColor || base.borderColor).slice(0, 80),
    radius: Math.max(0, Math.min(24, Number(raw.radius ?? base.radius))),
    cardOpacity: Math.max(25, Math.min(100, Number(raw.cardOpacity ?? base.cardOpacity))),
    fontPreset: FONT_FAMILIES[raw.fontPreset] ? raw.fontPreset : base.fontPreset,
    bgImage: sanitizeImageSource(raw.bgImage),
    bgDim: Math.max(0, Math.min(92, Number(raw.bgDim ?? base.bgDim))),
    bgBlur: Math.max(0, Math.min(20, Number(raw.bgBlur ?? base.bgBlur))),
    bgFit: raw.bgFit === 'contain' ? 'contain' : 'cover',
    bgPosition: ['center', 'top', 'bottom', 'left', 'right'].includes(raw.bgPosition) ? raw.bgPosition : 'center',
    avatarImage: sanitizeImageSource(raw.avatarImage),
    avatarSize: Math.max(28, Math.min(84, Number(raw.avatarSize ?? 44))),
    headerSubtitle: String(raw.headerSubtitle || '').trim().slice(0, 60),
    customCss: String(raw.customCss || '').replace(/<\/style/gi, '').slice(0, 4000),
    // Custom panel presentation & trigger button customization
    panelMode: PANEL_MODES[raw.panelMode] ? raw.panelMode : 'inline_bottom',
    panelDefaultOpen: raw.panelDefaultOpen !== undefined ? Boolean(raw.panelDefaultOpen) : (raw.panelMode ? raw.panelMode === 'inline_bottom' : true),
    panelWidth: Math.max(280, Math.min(960, Number(raw.panelWidth ?? 560))),
    showTriggerButton: raw.showTriggerButton !== false,
    buttonPosition: BUTTON_POSITIONS[raw.buttonPosition] ? raw.buttonPosition : 'inline_right',
    buttonOffsetX: Math.max(0, Math.min(260, Number(raw.buttonOffsetX ?? 20))),
    buttonOffsetY: Math.max(0, Math.min(260, Number(raw.buttonOffsetY ?? 76))),
    buttonShape: BUTTON_SHAPES[raw.buttonShape] ? raw.buttonShape : 'pill',
    buttonSize: Math.max(32, Math.min(120, Number(raw.buttonSize ?? 52))),
    buttonLabel: String(raw.buttonLabel ?? '状态栏').trim().slice(0, 24),
    buttonImage: sanitizeImageSource(raw.buttonImage),
    buttonImageFit: raw.buttonImageFit === 'contain' ? 'contain' : 'cover',
    buttonShowLabelWithImage: Boolean(raw.buttonShowLabelWithImage),
    buttonAnim: BUTTON_ANIMS[raw.buttonAnim] ? raw.buttonAnim : 'pulse',
    buttonDraggable: Boolean(raw.buttonDraggable),
  };
}

export function createId(prefix = 'blk') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function prefixedKey(block) {
  const raw = String(block?.name || '未命名').trim().replace(/^[_$]+/, '') || '未命名';
  if (block?.access === 'readonly') return `_${raw}`;
  if (block?.access === 'hidden') return `$${raw}`;
  return raw;
}

export function stripPrefix(key) {
  return String(key || '').replace(/^[_$]+/, '');
}

export function jsStr(val) {
  return JSON.stringify(String(val ?? ''));
}

export function jsKey(key) {
  const k = String(key ?? '');
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) || /^[\u4e00-\u9fa5_$][\u4e00-\u9fa5A-Za-z0-9_$]*$/.test(k)) {
    return k;
  }
  return JSON.stringify(k);
}

function yamlScalar(val) {
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  const s = String(val ?? '');
  if (s === '') return '""';
  if (/^(true|false|null|~|\d+(\.\d+)?)$/i.test(s) || /[:#\-\[\]{},&*!?|>'\"%@`\n]/.test(s) || /^\s|\s$/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
}

function yamlKey(key) {
  const s = String(key ?? '');
  if (/[:#\-\[\]{},&*!?|>'\"%@`\s]/.test(s) || s === '') return JSON.stringify(s);
  return s;
}

export function normalizeBlueprint(input) {
  const base = input && typeof input === 'object' ? input : {};
  const metaIn = base.meta && typeof base.meta === 'object' ? base.meta : {};
  const meta = {
    projectName: String(metaIn.projectName || '我的MVU角色卡').trim() || '我的MVU角色卡',
    worldbookName: String(metaIn.worldbookName || '角色世界书').trim() || '角色世界书',
    cdn: metaIn.cdn === 'fastly' ? 'fastly' : 'testingcf',
    updateMode: metaIn.updateMode === 'inline_ai' ? 'inline_ai' : 'extra_model',
    analysisLang: ['zh', 'classical_zh', 'en'].includes(metaIn.analysisLang) ? metaIn.analysisLang : 'zh',
    analysisMaxWords: Math.max(120, Math.min(800, Number(metaIn.analysisMaxWords) || 250)),
    hideUpdateBlockInDisplay: Boolean(metaIn.hideUpdateBlockInDisplay),
    placeholderMaxDepth: Math.max(0, Math.min(10, Number(metaIn.placeholderMaxDepth ?? 2))),
    useConflictSafeRegex: Boolean(metaIn.useConflictSafeRegex),
    includeStatusBarRegex: metaIn.includeStatusBarRegex !== false,
    miemieMode: Boolean(metaIn.miemieMode),
    useFirstTurnInit: Boolean(metaIn.useFirstTurnInit ?? metaIn.miemieMode),
    statusMountMode: metaIn.statusMountMode === 'script_floor' ? 'script_floor' : 'regex_iframe',
    disableMiemieXmlStatus: metaIn.disableMiemieXmlStatus !== false,
    baseOrderOffset: Math.max(100, Math.min(9999, Number(metaIn.baseOrderOffset) || 900)),
    targetCardPath: String(metaIn.targetCardPath || '').trim(),
    notes: String(metaIn.notes || '').trim(),
  };

  function normBlock(b) {
    const kind = BLOCK_KINDS[b?.kind] ? b.kind : 'text';
    const access = ['normal', 'readonly', 'hidden'].includes(b?.access) ? b.access : 'normal';
    const node = {
      id: String(b?.id || createId('blk')),
      kind,
      name: String(b?.name || '新字段').trim() || '新字段',
      access,
      rule: String(b?.rule || '').trim(),
      checkQuestion: String(b?.checkQuestion || '').trim(),
      showInStatusBar: b?.showInStatusBar !== false,
    };
    if (kind === 'text') {
      node.defaultValue = String(b?.defaultValue ?? '待初始化');
    } else if (kind === 'number') {
      const defNum = Number(b?.defaultValue);
      node.defaultValue = Number.isFinite(defNum) ? defNum : 0;
      const minNum = b?.min === '' || b?.min === null || b?.min === undefined ? null : Number(b.min);
      const maxNum = b?.max === '' || b?.max === null || b?.max === undefined ? null : Number(b.max);
      node.min = Number.isFinite(minNum) ? minNum : null;
      node.max = Number.isFinite(maxNum) ? maxNum : null;
      node.integer = b?.integer !== false;
      node.pendingAllowed = Boolean(b?.pendingAllowed ?? (defNum === -1));
    } else if (kind === 'enum') {
      const opts = Array.isArray(b?.options)
        ? b.options.map((x) => String(x).trim()).filter(Boolean)
        : String(b?.options || '选项A,选项B').split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
      node.options = opts.length > 0 ? opts : ['默认'];
      node.defaultValue = node.options.includes(String(b?.defaultValue || '')) ? String(b.defaultValue) : node.options[0];
    } else if (kind === 'boolean') {
      node.defaultValue = Boolean(b?.defaultValue);
    } else if (kind === 'group') {
      node.children = Array.isArray(b?.children) ? b.children.map(normBlock) : [];
    } else if (kind === 'record') {
      node.keyLabel = String(b?.keyLabel || '名称').trim() || '名称';
      node.children = Array.isArray(b?.children) ? b.children.map(normBlock) : [];
    } else if (kind === 'preaudit') {
      node.keyLabel = String(b?.keyLabel || '待审项名称').trim() || '待审项名称';
      node.targetPath = String(b?.targetPath || '/主角/物品栏').trim() || '/主角/物品栏';
      node.auditCriteria = String(b?.auditCriteria || '结合当前科技/资源/角色实力判定是否合理').trim();
      node.children = Array.isArray(b?.children) ? b.children.map(normBlock) : [];
    }
    return node;
  }

  const blocks = Array.isArray(base.blocks) ? base.blocks.map(normBlock) : [];
  const ejsRules = Array.isArray(base.ejsRules)
    ? base.ejsRules.map((r) => ({
        id: String(r?.id || createId('ejs')),
        path: String(r?.path || '').trim(),
        operator: ['===', '!==', '>=', '<=', '>', '<', 'includes'].includes(r?.operator) ? r.operator : '===',
        value: String(r?.value ?? '').trim(),
        entryName: String(r?.entryName || '').trim(),
        note: String(r?.note || '').trim(),
      }))
    : [];

  const frontendWriteTargets = Array.isArray(base.frontendWriteTargets)
    ? base.frontendWriteTargets.map((t) => ({
        id: String(t?.id || createId('fw')),
        path: String(t?.path || '').trim(),
        sampleValue: t?.sampleValue ?? '',
      }))
    : [];

  return {
    schemaVersion: SCHEMA_VERSION,
    meta,
    theme: normalizeTheme(base.theme),
    customPanel: normalizeCustomPanel(base.customPanel),
    blocks,
    ejsRules,
    frontendWriteTargets,
  };
}

export function collectFlatLeaves(blocks, parentPath = []) {
  const out = [];
  for (const b of blocks || []) {
    const key = prefixedKey(b);
    const cur = [...parentPath, key];
    if (b.kind === 'group') {
      out.push(...collectFlatLeaves(b.children, cur));
    } else if (b.kind === 'record' || b.kind === 'preaudit') {
      out.push({
        block: b,
        dotPath: cur.join('.'),
        slashPath: '/' + cur.join('/'),
        segments: cur,
        isCollection: true,
      });
    } else {
      out.push({
        block: b,
        dotPath: cur.join('.'),
        slashPath: '/' + cur.join('/'),
        segments: cur,
        isCollection: false,
      });
    }
  }
  return out;
}

// 1. MVU Loader Script
export function generateMvuLoader(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const host = CDN_HOSTS[bp.meta.cdn] || CDN_HOSTS.testingcf;
  return [
    `// 酒馆助手 -> 角色脚本 -> 名称建议：MVU变量框架`,
    `// 当前 CDN：${host.label}（若遇状态栏白框，可在面板切至 fastly 并清浏览器缓存）`,
    `import '${host.mvuBundle}';`,
  ].join('\n');
}

// 2. Robust Zod Schema Script
function usesPendingHelper(blocks, useFirstTurnInit) {
  for (const b of blocks || []) {
    if (b.kind === 'number' && (b.pendingAllowed || b.defaultValue === -1) && (b.min !== null || b.max !== null || useFirstTurnInit)) {
      return true;
    }
    if (b.children?.length && usesPendingHelper(b.children, useFirstTurnInit)) return true;
  }
  return false;
}

function emitZodNode(node, indent = 2, useFirstTurnInit = false) {
  const pad = ' '.repeat(indent);
  const childPad = ' '.repeat(indent + 2);

  if (node.kind === 'text') {
    const def = jsStr(node.defaultValue ?? (useFirstTurnInit ? '' : '待初始化'));
    return `z.coerce.string().nullable().optional().transform(v => v ?? ${def}).catch(${def}).prefault(${def})`;
  }
  if (node.kind === 'number') {
    const def = Number.isFinite(Number(node.defaultValue)) ? Number(node.defaultValue) : 0;
    const parts = [`z.coerce.number().catch(${def})`];
    const hasMin = node.min !== null && node.min !== undefined;
    const hasMax = node.max !== null && node.max !== undefined;
    const allowPending = Boolean(node.pendingAllowed || def === -1);
    if (allowPending && hasMin && hasMax) {
      parts.push(`.transform(v => ${node.integer ? '范围整' : '范围'}(v, ${node.min}, ${node.max}))`);
    } else if (hasMin && hasMax) {
      parts.push(`.transform(v => ${node.integer ? 'Math.round(' : ''}_.clamp(v, ${node.min}, ${node.max})${node.integer ? ')' : ''})`);
    } else if (hasMin) {
      parts.push(`.transform(v => ${allowPending ? `(Number(v) === 待定 ? 待定 : ` : ''}${node.integer ? 'Math.round(' : ''}Math.max(${node.min}, v)${node.integer ? ')' : ''}${allowPending ? ')' : ''})`);
    } else if (hasMax) {
      parts.push(`.transform(v => ${allowPending ? `(Number(v) === 待定 ? 待定 : ` : ''}${node.integer ? 'Math.round(' : ''}Math.min(${node.max}, v)${node.integer ? ')' : ''}${allowPending ? ')' : ''})`);
    } else if (node.integer) {
      parts.push('.transform(v => Math.round(v))');
    }
    parts.push(`.prefault(${def === -1 && allowPending ? '待定' : def})`);
    return parts.join('');
  }
  if (node.kind === 'enum') {
    const opts = node.options?.length ? node.options : ['默认'];
    const def = opts.includes(node.defaultValue) ? node.defaultValue : opts[0];
    const listStr = opts.map(jsStr).join(', ');
    return `z.enum([${listStr}]).catch(${jsStr(def)}).prefault(${jsStr(def)})`;
  }
  if (node.kind === 'boolean') {
    const def = node.defaultValue ? 'true' : 'false';
    return `z.coerce.boolean().catch(${def}).prefault(${def})`;
  }
  if (node.kind === 'group') {
    if (!node.children || node.children.length === 0) {
      return 'z.object({}).prefault({})';
    }
    const inner = node.children
      .map((c) => `${childPad}${jsKey(prefixedKey(c))}: ${emitZodNode(c, indent + 2, useFirstTurnInit)},`)
      .join('\n');
    return `z.object({\n${inner}\n${pad}}).prefault({})`;
  }
  if (node.kind === 'record' || node.kind === 'preaudit') {
    const keyDesc = jsStr(node.keyLabel || (node.kind === 'preaudit' ? '待审项名称' : '名称'));
    let valExpr;
    if (!node.children || node.children.length === 0) {
      valExpr = `z.coerce.string().catch('').prefault('')`;
    } else {
      const inner = node.children
        .map((c) => `${' '.repeat(indent + 4)}${jsKey(prefixedKey(c))}: ${emitZodNode(c, indent + 4, useFirstTurnInit)},`)
        .join('\n');
      valExpr = `z.object({\n${inner}\n${childPad}}).prefault({})`;
    }
    const descSuffix =
      node.kind === 'preaudit'
        ? `.describe(${jsStr(`玩家提交的自定义待审队列。前端直接写入，禁止AI新增；AI审核通过后insert至${node.targetPath}并remove此项，不通过直接remove。`)})`
        : '';
    return `parseStr(z.record(\n${childPad}z.string().describe(${keyDesc}),\n${childPad}${valExpr},\n${pad})).prefault({})${descSuffix}`;
  }
  return `z.coerce.string().catch('').prefault('')`;
}

export function generateZodSchema(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const host = CDN_HOSTS[bp.meta.cdn] || CDN_HOSTS.testingcf;
  const hasRecord = JSON.stringify(bp.blocks).includes('"record"') || JSON.stringify(bp.blocks).includes('"preaudit"');
  const needPending = usesPendingHelper(bp.blocks, bp.meta.useFirstTurnInit);

  const lines = [
    `// 酒馆助手 -> 角色脚本 -> 名称建议：MVU ZOD`,
    `// 抗降智加固版：全字段 coerce + catch + prefault 兜底，防止 AI 填错单字段导致整块对象丢失`,
    `import { registerMvuSchema } from '${host.mvuZod}';`,
    '',
  ];

  if (needPending) {
    lines.push(
      `// 咩卡首轮定值约定：-1 表示「待确定」，钳制时只放过正好是 -1 的值，其他越界值照常钳制`,
      `const 待定 = -1;`,
      `const 范围 = (v, 下限, 上限) => (Number(v) === 待定 ? 待定 : _.clamp(Number(v) || 0, 下限, 上限));`,
      `const 范围整 = (v, 下限, 上限) => (Number(v) === 待定 ? 待定 : Math.round(_.clamp(Number(v) || 0, 下限, 上限)));`,
      '',
    );
  }

  if (hasRecord) {
    lines.push(
      `// 兜底工具：兼容 AI 抽风将 record 对象序列化成 JSON 字符串的情况`,
      `const parseStr = (schema) =>`,
      `  z.preprocess((val) => {`,
      `    if (typeof val === 'string') {`,
      `      try { return JSON.parse(val); } catch { return val; }`,
      `    }`,
      `    return val;`,
      `  }, schema);`,
      '',
    );
  }

  lines.push('export const Schema = z.object({');
  for (const b of bp.blocks) {
    lines.push(`  ${jsKey(prefixedKey(b))}: ${emitZodNode(b, 2, bp.meta.useFirstTurnInit)},`);
  }
  lines.push('});', '', '$(() => {', '  registerMvuSchema(Schema);', '});');
  return lines.join('\n');
}

// 3. initvar YAML
function emitYamlLines(blocks, indent = 0) {
  const pad = ' '.repeat(indent);
  const lines = [];
  for (const b of blocks || []) {
    const k = yamlKey(prefixedKey(b));
    if (b.kind === 'group') {
      if (!b.children || b.children.length === 0) {
        lines.push(`${pad}${k}: {}`);
      } else {
        lines.push(`${pad}${k}:`);
        lines.push(...emitYamlLines(b.children, indent + 2));
      }
    } else if (b.kind === 'record' || b.kind === 'preaudit') {
      lines.push(`${pad}${k}: {}`);
    } else {
      lines.push(`${pad}${k}: ${yamlScalar(b.defaultValue)}`);
    }
  }
  return lines;
}

export function generateInitvarYaml(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const body = emitYamlLines(bp.blocks, 0);
  if (body.length === 0) return '# 请先在左侧添加变量积木\n';
  return body.join('\n');
}

// 4. valid_paths & Output Format Entry ([mvu_update]变量输出格式)
function describeLeafCompact(b) {
  const key = prefixedKey(b);
  if (b.kind === 'number') {
    const range =
      b.min !== null && b.max !== null
        ? `${b.min}~${b.max}`
        : b.min !== null
          ? `>=${b.min}`
          : b.max !== null
            ? `<=${b.max}`
            : 'number';
    return `${key}(${range})`;
  }
  if (b.kind === 'enum') {
    return `${key}(enum:${(b.options || []).join('/')})`;
  }
  if (b.kind === 'boolean') {
    return `${key}(bool)`;
  }
  return `${key}(string)`;
}

export function collectValidPathLines(blocks, parentSegments = []) {
  const lines = [];
  const writablePrimitives = [];

  for (const b of blocks || []) {
    if (b.access === 'readonly') continue; // `_` is readonly, excluded from writable valid_paths
    const key = prefixedKey(b);
    const nextSegs = [...parentSegments, key];
    if (b.kind === 'group') {
      lines.push(...collectValidPathLines(b.children, nextSegs));
    } else if (b.kind === 'record') {
      const pathStr = `/${nextSegs.join('/')}/{${b.keyLabel || '名称'}}`;
      if (b.children && b.children.length > 0) {
        const schemaSummary = b.children
          .filter((c) => c.access !== 'readonly')
          .map(describeLeafCompact)
          .join(', ');
        lines.push(`${pathStr}  insert/remove -> {${schemaSummary}}`);
      } else {
        lines.push(`${pathStr}  insert/remove -> value(string)`);
      }
    } else if (b.kind === 'preaudit') {
      const pathStr = `/${nextSegs.join('/')}/{${b.keyLabel || '待审项'}}`;
      lines.push(`${pathStr}  [仅remove，禁止AI新增] 审核通过则insert至 ${b.targetPath} 并remove本项；驳回直接remove`);
    } else {
      writablePrimitives.push(b);
    }
  }

  if (writablePrimitives.length > 0) {
    const prefix = parentSegments.length > 0 ? `/${parentSegments.join('/')}/` : '/';
    const grouped = `{${writablePrimitives.map(describeLeafCompact).join(', ')}}`;
    lines.unshift(`${prefix}${grouped}`);
  }

  return lines;
}

function collectAnalysisQuestions(blocks, parentSegments = []) {
  const qs = [];
  for (const b of blocks || []) {
    if (b.access === 'readonly') continue;
    const key = prefixedKey(b);
    const segs = [...parentSegments, key];
    const label = segs.join('.');

    if (b.checkQuestion) {
      qs.push(`- ${b.checkQuestion}`);
    } else if (b.kind === 'preaudit') {
      qs.push(`- ${label}有待审项？按设定判定合理性：通过->insert至${b.targetPath}+remove待审项；不通过->remove并说明`);
    } else if (b.kind === 'record') {
      const subNames = (b.children || []).map((c) => prefixedKey(c)).join('/');
      qs.push(`- ${label}有增删或变动？${subNames ? `必填字段(${subNames})` : ''}`);
    } else if (b.kind === 'group' && parentSegments.length === 0) {
      const childSummary = (b.children || [])
        .filter((c) => c.access !== 'readonly')
        .map((c) => prefixedKey(c))
        .slice(0, 6)
        .join('/');
      if (childSummary) {
        qs.push(`- ${label}更新？检查：${childSummary}`);
      }
      // Also check nested preaudit/records/custom checkQuestions inside
      for (const sub of b.children || []) {
        if (sub.kind === 'preaudit' || sub.kind === 'record' || sub.checkQuestion) {
          qs.push(...collectAnalysisQuestions([sub], segs));
        } else if (sub.kind === 'group') {
          for (const gChild of sub.children || []) {
            if (gChild.kind === 'preaudit' || gChild.kind === 'record' || gChild.checkQuestion) {
              qs.push(...collectAnalysisQuestions([gChild], [...segs, prefixedKey(sub)]));
            }
          }
        }
      }
    }
  }
  return qs;
}

export function generateOutputFormat(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const validPaths = collectValidPathLines(bp.blocks);
  const questions = collectAnalysisQuestions(bp.blocks);
  if (questions.length === 0) {
    questions.push('- 检查本轮剧情引发的所有数值、状态、物品与人物变化');
  }

  const langHeader =
    bp.meta.analysisLang === 'classical_zh'
      ? `$(文言文 限${bp.meta.analysisMaxWords}字 逐条诘问 严审每一路径)`
      : bp.meta.analysisLang === 'en'
        ? `$(IN ENGLISH, up to ${bp.meta.analysisMaxWords} words, check item by item)`
        : `$(简体中文 限${bp.meta.analysisMaxWords}字 逐条诘问 严禁漏检)`;

  const validPathsBlock = validPaths.length
    ? validPaths.map((l) => `  ${l}`).join('\n')
    : '  # (请先添加至少一个可写变量积木)';

  return `变量输出格式:
rule:
  - you must output the update analysis and the actual update commands at once in the end of the reply
  - MUST output complete closing tags </Analysis>, </JSONPatch>, and </UpdateVariable>; never truncate
  - the update commands work like the **JSON Patch (RFC 6902)** standard, must be a valid JSON array containing operation objects, supporting:
    - replace: replace the value of existing paths
    - delta: update the value of existing number paths by a numeric delta
    - insert: insert new items into an object or array (use \`-\` as array index to append)
    - remove: remove existing items from an object or array
    - move: move a value from \`from\` to \`to\`
  - ONLY use paths listed in \`valid_paths\`; never invent non-existent paths
  - don't update field names starting with \`_\` as they are readonly
valid_paths: |-
${validPathsBlock}
format: |-
  <UpdateVariable>
  <Analysis>${langHeader}
${questions.map((q) => `  ${q}`).join('\n')}
  </Analysis>
  <JSONPatch>
  [
    { "op": "replace", "path": "/路径/字段", "value": "新值" },
    { "op": "delta", "path": "/路径/数值字段", "value": -10 },
    { "op": "insert", "path": "/路径/列表/新名称", "value": { "字段": "值" } },
    { "op": "remove", "path": "/路径/列表/旧名称" }
  ]
  </JSONPatch>
  </UpdateVariable>`;
}

// 5. Telegraph Update Rules ([mvu_update]变量更新规则)
function collectTelegraphRules(blocks, parentLabel = '') {
  const sections = [];
  for (const b of blocks || []) {
    const key = prefixedKey(b);
    const full = parentLabel ? `${parentLabel}.${key}` : key;
    if (b.access === 'readonly') {
      sections.push(`  - ${full}: [只读禁改]`);
      continue;
    }
    if (b.kind === 'group') {
      if (!parentLabel) {
        sections.push(`${key}:`);
        sections.push(...collectTelegraphRules(b.children, ''));
      } else {
        sections.push(...collectTelegraphRules(b.children, full));
      }
    } else if (b.kind === 'number') {
      const range = b.min !== null && b.max !== null ? `(${b.min}~${b.max})` : '';
      const hint = b.rule || `随剧情用delta增减${range}`;
      sections.push(`  - ${full}${range}: ${hint}`);
    } else if (b.kind === 'enum') {
      const opts = (b.options || []).join('/');
      const hint = b.rule || `仅限[${opts}]内replace`;
      sections.push(`  - ${full}[${opts}]: ${hint}`);
    } else if (b.kind === 'boolean') {
      const hint = b.rule || '条件达成replace为true/false';
      sections.push(`  - ${full}(bool): ${hint}`);
    } else if (b.kind === 'record') {
      const subFields = (b.children || []).map((c) => prefixedKey(c)).join('+');
      const hint = b.rule || `新增insert 移出remove 修改单字段replace 禁整表覆盖`;
      sections.push(`  - ${full}(动态表${subFields ? `:${subFields}` : ''}): ${hint}`);
    } else if (b.kind === 'preaudit') {
      const hint = b.rule || `前端写入 AI每轮必审 判定依据:${b.auditCriteria} 通过->insert至${b.targetPath}+remove本项 驳回->remove`;
      sections.push(`  - ${full}[预审核队列]: ${hint}`);
    } else {
      const hint = b.rule || '有剧情实质变动时replace 否则不动';
      sections.push(`  - ${full}: ${hint}`);
    }
  }
  return sections;
}

export function generateUpdateRules(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const rules = collectTelegraphRules(bp.blocks);
  const out = ['变量更新规则_电报体:'];
  if (bp.meta.useFirstTurnInit) {
    out.push(
      '  首轮定值:',
      '    - 故事开始后首次更新须依据玩家设定与开场正文，将 -1 / 空串 / 空集合补全为真实起始值',
      '    - 尚未在剧情中揭晓的信息保持 -1 或空串，严禁编造；只录入玩家真实接触过的人物与物品',
    );
  }
  if (bp.meta.miemieMode) {
    out.push(
      '  咩系卡约定:',
      '    - 严禁凭空捏造等级或 EXP 字段；成长仅体现为技能熟练度(入门/熟练/精通)、物品变化与关系深化',
    );
  }
  out.push(...(rules.length ? rules : ['  # 请先添加积木块']));
  return out.join('\n');
}

export function generateVariableListEntry() {
  return `<status_current_variables>\n{{format_message_variable::stat_data}}\n</status_current_variables>`;
}

export function generateFormatEmphasisEntry() {
  return [
    '---',
    '变量输出格式强调:',
    '  rule: The following must be inserted to the end of reply, and cannot be omitted; must include closing </JSONPatch> and </UpdateVariable> tags.',
    '  format: |-',
    '    <UpdateVariable>',
    '    ...',
    '    </UpdateVariable>',
  ].join('\n');
}

function buildButtonStyleCss(btnSelector, th, cardBgRgba) {
  const shape = BUTTON_SHAPES[th.buttonShape] || BUTTON_SHAPES.pill;
  const isWide = th.buttonShape === 'pill' || th.buttonShape === 'sharp';
  const hasImg = Boolean(th.buttonImage);
  const size = th.buttonSize;
  const widthCss = isWide
    ? `min-width: ${size}px; height: ${Math.max(32, Math.round(size * 0.72))}px;`
    : `width: ${size}px; height: ${size}px;`;
  const animCss =
    th.buttonAnim === 'float'
      ? `animation: mvuBtnFloat 2.8s ease-in-out infinite;`
      : th.buttonAnim === 'pulse'
        ? `animation: mvuBtnPulse 2.4s ease-in-out infinite;`
        : '';
  const hoverCss =
    th.buttonAnim === 'bounce'
      ? `transform: translateY(-3px) scale(1.06);`
      : `transform: scale(1.05); filter: brightness(1.08);`;

  return `
@keyframes mvuBtnFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
@keyframes mvuBtnPulse { 0%,100% { box-shadow: 0 4px 16px ${hexToRgba(th.accent, 0.35)}; } 50% { box-shadow: 0 4px 26px ${hexToRgba(th.accent, 0.75)}; } }
${btnSelector} {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  ${widthCss}
  background: ${hasImg && !isWide ? 'transparent' : cardBgRgba};
  color: ${th.textColor};
  border: 1.5px solid ${th.accent};
  box-shadow: 0 4px 16px rgba(0,0,0,0.38);
  cursor: pointer;
  user-select: none;
  font-family: ${FONT_FAMILIES[th.fontPreset] || FONT_FAMILIES.sans};
  font-size: 12.5px;
  font-weight: 700;
  overflow: hidden;
  transition: transform 0.16s ease, filter 0.16s ease, box-shadow 0.16s ease;
  ${shape.css}
  ${animCss}
}
${btnSelector}:hover { ${hoverCss} }
${btnSelector} .mvu-btn-img {
  width: ${isWide ? `${Math.max(22, Math.round(size * 0.52))}px` : '100%'};
  height: ${isWide ? `${Math.max(22, Math.round(size * 0.52))}px` : '100%'};
  object-fit: ${th.buttonShape === 'free_image' ? 'contain' : th.buttonImageFit};
  border-radius: ${isWide ? '6px' : '0'};
  display: block;
  pointer-events: none;
  flex-shrink: 0;
}
${btnSelector} .mvu-btn-lbl {
  white-space: nowrap;
  pointer-events: none;
  ${hasImg && !isWide ? `position: absolute; bottom: 2px; left: 50%; transform: translateX(-50%); font-size: 10px; padding: 1px 6px; border-radius: 999px; background: ${hexToRgba(th.panelBg, 0.85)}; color: ${th.textColor};` : ''}
}`;
}

function buildFloatingPosCss(th) {
  const x = th.buttonOffsetX;
  const y = th.buttonOffsetY;
  switch (th.buttonPosition) {
    case 'bottom_left':
      return `left: ${x}px; bottom: ${y}px;`;
    case 'top_right':
      return `right: ${x}px; top: ${y}px;`;
    case 'top_left':
      return `left: ${x}px; top: ${y}px;`;
    case 'right_middle':
      return `right: ${x}px; top: 50%; transform: translateY(-50%);`;
    case 'left_middle':
      return `left: ${x}px; top: 50%; transform: translateY(-50%);`;
    case 'bottom_right':
    default:
      return `right: ${x}px; bottom: ${y}px;`;
  }
}

function buildInlineAlignCss(pos) {
  if (pos === 'inline_left' || pos === 'bottom_left' || pos === 'top_left' || pos === 'left_middle') return 'flex-start';
  if (pos === 'inline_center') return 'center';
  return 'flex-end';
}

// 6. Dynamic DOM Status Bar HTML (supports custom theme, wallpaper/avatar, and custom trigger button)
export function generateStatusBarHtml(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const th = bp.theme;
  const fontFamily = FONT_FAMILIES[th.fontPreset] || FONT_FAMILIES.sans;
  const cardBgRgba = hexToRgba(th.cardBg, th.cardOpacity / 100);
  const panelBgRgba = hexToRgba(th.panelBg, th.bgImage ? 0.88 : 0.96);
  const dimOverlayRgba = hexToRgba(th.panelBg, th.bgDim / 100);
  const safeTitle = bp.meta.projectName.replace(/[<>&]/g, '');
  const safeSubtitle = (th.headerSubtitle || '').replace(/[<>&]/g, '');
  const safeBtnLabel = (th.buttonLabel || '状态栏').replace(/[<>&]/g, '');
  const showBtn = th.showTriggerButton || !th.panelDefaultOpen;
  const isWideBtn = th.buttonShape === 'pill' || th.buttonShape === 'sharp';
  const showLabelInside = !th.buttonImage || isWideBtn || th.buttonShowLabelWithImage;
  const justify = buildInlineAlignCss(th.buttonPosition);

  const renderSpec = bp.blocks
    .filter((b) => b.showInStatusBar !== false)
    .map(function mapBlock(b) {
      return {
        kind: b.kind,
        name: b.name,
        key: prefixedKey(b),
        min: b.min ?? null,
        max: b.max ?? null,
        keyLabel: b.keyLabel || '',
        children: (b.children || []).filter((c) => c.showInStatusBar !== false).map(mapBlock),
      };
    });

  const bgLayerCss = th.bgImage
    ? `
  .mvu-panel::before {
    content: "";
    position: absolute;
    inset: -${th.bgBlur * 2}px;
    background-image: url(${safeCssUrlLiteral(th.bgImage)});
    background-size: ${th.bgFit};
    background-position: ${th.bgPosition};
    background-repeat: no-repeat;
    filter: blur(${th.bgBlur}px);
    z-index: 0;
    pointer-events: none;
  }
  .mvu-panel::after {
    content: "";
    position: absolute;
    inset: 0;
    background: ${dimOverlayRgba};
    z-index: 1;
    pointer-events: none;
  }`
    : '';

  const avatarHtml = th.avatarImage
    ? `<img class="mvu-avatar" src=${JSON.stringify(th.avatarImage)} alt="" />`
    : '';

  const btnInnerHtml = [
    th.buttonImage ? `<img class="mvu-btn-img" src=${JSON.stringify(th.buttonImage)} alt="" />` : '',
    showLabelInside ? `<span class="mvu-btn-lbl">${safeBtnLabel}</span>` : '',
  ].join('');

  const useCustomCanvas = Boolean(bp.customPanel?.enabled && bp.customPanel.pages.length > 0);
  const customCanvasCss = useCustomCanvas ? buildCustomPanelRuntimeCss('.mvu-panel', th, cardBgRgba) : '';
  const customCanvasJs = useCustomCanvas ? buildCustomPanelRuntimeJs(bp.customPanel) : '';

  const triggerBarHtml = showBtn
    ? `<div class="mvu-trigger-bar"><button type="button" id="mvu-toggle-btn" class="mvu-trigger-btn" title="${safeBtnLabel}">${btnInnerHtml}</button></div>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  :root {
    --bg: ${panelBgRgba};
    --card: ${cardBgRgba};
    --line: ${th.borderColor};
    --text: ${th.textColor};
    --muted: ${th.mutedColor};
    --accent: ${th.accent};
    --accent2: ${th.accent2};
    --radius: ${th.radius}px;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 8px;
    background: transparent;
    color: var(--text);
    font-family: ${fontFamily};
    font-size: 13px;
  }
  .mvu-trigger-bar {
    display: flex;
    justify-content: ${justify};
    margin-bottom: 8px;
  }
  ${buildButtonStyleCss('.mvu-trigger-btn', th, cardBgRgba)}
  .mvu-panel {
    position: relative;
    overflow: hidden;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 12px;
    max-width: ${th.panelMode === 'inline_bottom' ? '100%' : `${th.panelWidth}px`};
    margin: ${th.panelMode === 'center_modal' ? '0 auto' : '0'};
    box-shadow: 0 8px 24px rgba(0,0,0,0.32);
  }
  .mvu-panel[hidden] { display: none; }${bgLayerCss}
  .mvu-inner { position: relative; z-index: 2; }
  .mvu-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 9px;
    margin-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .mvu-head-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .mvu-avatar {
    width: ${th.avatarSize}px;
    height: ${th.avatarSize}px;
    border-radius: ${Math.min(12, Math.max(6, Math.round(th.radius * 0.8)))}px;
    object-fit: cover;
    border: 1.5px solid var(--accent);
    box-shadow: 0 2px 10px rgba(0,0,0,0.35);
    flex-shrink: 0;
  }
  .mvu-title { font-weight: 700; font-size: 14.5px; letter-spacing: 0.3px; color: var(--text); }
  .mvu-sub { font-size: 11px; color: var(--muted); margin-top: 1px; }
  .mvu-badge { font-size: 11px; color: var(--accent); border: 1px solid var(--line); background: var(--card); padding: 2px 9px; border-radius: 999px; flex-shrink: 0; }
  .mvu-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .mvu-group {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: ${Math.max(4, th.radius - 2)}px;
    padding: 10px;
    backdrop-filter: blur(8px);
  }
  .mvu-group-title { font-weight: 700; color: var(--accent); margin-bottom: 8px; font-size: 12px; letter-spacing: 0.3px; }
  .mvu-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 3px 0; border-bottom: 1px dashed var(--line); }
  .mvu-row:last-child { border-bottom: none; }
  .mvu-k { color: var(--muted); font-size: 12px; flex-shrink: 0; }
  .mvu-v { color: var(--text); text-align: right; word-break: break-word; }
  .mvu-bar-wrap { margin: 5px 0; }
  .mvu-bar-top { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 3px; }
  .mvu-bar { height: 7px; border-radius: 999px; background: rgba(128,128,128,0.22); overflow: hidden; }
  .mvu-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--accent), var(--accent2)); transition: width 0.25s ease; }
  .mvu-rec-item { background: rgba(128,128,128,0.08); border: 1px solid var(--line); border-radius: ${Math.max(4, th.radius - 4)}px; padding: 6px 8px; margin-top: 6px; }
  .mvu-rec-name { font-weight: 600; color: var(--text); margin-bottom: 4px; font-size: 12px; }
  .mvu-empty { color: var(--muted); font-size: 12px; font-style: italic; }
  .mvu-err { color: #fca5a5; background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.35); border-radius: 8px; padding: 8px 10px; }${customCanvasCss}
${th.customCss ? `  /* 作者自定义美化 CSS */\n${th.customCss}\n` : ''}</style>
</head>
<body>
${triggerBarHtml}
<div class="mvu-panel" id="mvu-panel-shell"${th.panelDefaultOpen ? '' : ' hidden'}>
  <div class="mvu-inner">
    <div class="mvu-head">
      <div class="mvu-head-left">
        ${avatarHtml}
        <div>
          <div class="mvu-title">${safeTitle}</div>
          ${safeSubtitle ? `<div class="mvu-sub">${safeSubtitle}</div>` : ''}
        </div>
      </div>
      <span class="mvu-badge" id="mvu-sync">读取中...</span>
    </div>
    <div id="mvu-root" class="mvu-grid"></div>
  </div>
</div>
<script>
(function () {
  const SPEC = ${JSON.stringify(renderSpec)};
  const toggleBtn = document.getElementById('mvu-toggle-btn');
  const panelShell = document.getElementById('mvu-panel-shell');
  if (toggleBtn && panelShell) {
    toggleBtn.addEventListener('click', () => {
      panelShell.hidden = !panelShell.hidden;
    });
  }

  function readStatData() {
    try {
      const p = window.parent || window;
      if (p.Mvu && typeof p.Mvu.getMvuData === 'function') {
        const msgId = typeof window.getCurrentMessageId === 'function' ? window.getCurrentMessageId() : -1;
        const d = p.Mvu.getMvuData({ type: 'message', message_id: msgId });
        if (d && d.stat_data) return d.stat_data;
      }
      if (typeof p.getAllVariables === 'function') {
        const all = p.getAllVariables();
        if (all && all.stat_data) return all.stat_data;
      }
    } catch (err) {
      return { __error: String(err) };
    }
    return null;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }
  function mk(d, tag, cls, txt) {
    const node = d.createElement(tag);
    if (cls) node.className = cls;
    if (txt !== undefined) node.textContent = String(txt);
    return node;
  }
  function unwrap(v) { return Array.isArray(v) && v.length === 2 && typeof v[1] === 'string' ? v[0] : v; }
${customCanvasJs}

  function renderField(container, spec, value) {
    if (spec.kind === 'group') {
      const sub = el('div', 'mvu-rec-item');
      sub.appendChild(el('div', 'mvu-rec-name', spec.name));
      const obj = value && typeof value === 'object' ? value : {};
      for (const child of spec.children || []) {
        renderField(sub, child, obj[child.key]);
      }
      container.appendChild(sub);
      return;
    }

    if (spec.kind === 'record' || spec.kind === 'preaudit') {
      const box = el('div', 'mvu-rec-item');
      box.appendChild(el('div', 'mvu-rec-name', spec.name));
      const rec = value && typeof value === 'object' ? value : {};
      const keys = Object.keys(rec);
      if (keys.length === 0) {
        box.appendChild(el('div', 'mvu-empty', '暂无记录'));
      } else {
        for (const k of keys) {
          const itemBox = el('div', 'mvu-rec-item');
          itemBox.appendChild(el('div', 'mvu-rec-name', k));
          const itemVal = rec[k];
          if (spec.children && spec.children.length > 0 && itemVal && typeof itemVal === 'object') {
            for (const c of spec.children) {
              renderField(itemBox, c, itemVal[c.key]);
            }
          } else {
            itemBox.appendChild(el('div', 'mvu-v', itemVal ?? '—'));
          }
          box.appendChild(itemBox);
        }
      }
      container.appendChild(box);
      return;
    }

    if (spec.kind === 'number' && spec.min !== null && spec.max !== null && spec.max > spec.min && value !== -1) {
      const num = Number(value);
      const safe = Number.isFinite(num) ? num : spec.min;
      const pct = Math.max(0, Math.min(100, ((safe - spec.min) / (spec.max - spec.min)) * 100));
      const wrap = el('div', 'mvu-bar-wrap');
      const top = el('div', 'mvu-bar-top');
      top.appendChild(el('span', 'mvu-k', spec.name));
      top.appendChild(el('span', 'mvu-v', safe + ' / ' + spec.max));
      const bar = el('div', 'mvu-bar');
      const fill = el('div', 'mvu-bar-fill');
      fill.style.width = pct.toFixed(1) + '%';
      bar.appendChild(fill);
      wrap.appendChild(top);
      wrap.appendChild(bar);
      container.appendChild(wrap);
      return;
    }

    const row = el('div', 'mvu-row');
    row.appendChild(el('span', 'mvu-k', spec.name));
    const display = value === -1 || value === '' || value == null ? '待确定' : (spec.kind === 'boolean' ? (value ? '是' : '否') : value);
    row.appendChild(el('span', 'mvu-v', display));
    container.appendChild(row);
  }

  function render() {
    const root = document.getElementById('mvu-root');
    const badge = document.getElementById('mvu-sync');
    root.innerHTML = '';
    const stat = readStatData();
    if (!stat || stat.__error) {
      badge.textContent = '未就绪';
      root.appendChild(el('div', 'mvu-err', stat && stat.__error
        ? '读取 stat_data 失败：' + stat.__error
        : '暂未检测到 MVU 数据（请确认已新开聊天且酒馆助手角色脚本与 CDN 正常加载）'));
      return;
    }
    badge.textContent = 'MVU 动态同步';
    if (typeof CUSTOM_PANEL === 'object' && CUSTOM_PANEL && CUSTOM_PANEL.enabled && CUSTOM_PANEL.pages.length > 0) {
      root.className = 'mvu-cp-host';
      const curMsgId = typeof window.getCurrentMessageId === 'function' ? window.getCurrentMessageId() : -1;
      cpRenderInto(document, root, stat, curMsgId, render);
      return;
    }
    for (const topSpec of SPEC) {
      const card = el('div', 'mvu-group');
      card.appendChild(el('div', 'mvu-group-title', topSpec.name));
      const val = stat[topSpec.key];
      if (topSpec.kind === 'group') {
        const obj = val && typeof val === 'object' ? val : {};
        for (const child of topSpec.children || []) {
          renderField(card, child, obj[child.key]);
        }
      } else {
        renderField(card, topSpec, val);
      }
      root.appendChild(card);
    }
  }

  render();
  try {
    const p = window.parent || window;
    if (p.eventOn && p.Mvu?.events?.VARIABLE_UPDATE_ENDED) {
      p.eventOn(p.Mvu.events.VARIABLE_UPDATE_ENDED, render);
    }
  } catch {}
})();
</script>
</body>
</html>`;
}

// 6b. Status Bar Character Script (supports BOTH floor-inline & floating/modal/drawer + custom image trigger button)
export function generateFloorStatusScript(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const th = bp.theme;
  const fontFamily = FONT_FAMILIES[th.fontPreset] || FONT_FAMILIES.sans;
  const cardBgRgba = hexToRgba(th.cardBg, th.cardOpacity / 100);
  const panelBgRgba = hexToRgba(th.panelBg, th.bgImage ? 0.88 : 0.94);
  const dimOverlayRgba = hexToRgba(th.panelBg, th.bgDim / 100);
  const isFloatingMode = Boolean(BUTTON_POSITIONS[th.buttonPosition]?.floating) || th.panelMode !== 'inline_bottom';
  const effectivePanelMode = isFloatingMode && th.panelMode === 'inline_bottom' ? 'floating_popup' : th.panelMode;
  const isWideBtn = th.buttonShape === 'pill' || th.buttonShape === 'sharp';
  const showLabelInside = !th.buttonImage || isWideBtn || th.buttonShowLabelWithImage;
  const inlineJustify = buildInlineAlignCss(th.buttonPosition);

  const renderSpec = bp.blocks
    .filter((b) => b.showInStatusBar !== false)
    .map(function mapBlock(b) {
      return {
        kind: b.kind,
        name: b.name,
        key: prefixedKey(b),
        min: b.min ?? null,
        max: b.max ?? null,
        keyLabel: b.keyLabel || '',
        children: (b.children || []).filter((c) => c.showInStatusBar !== false).map(mapBlock),
      };
    });

  const safeTitle = bp.meta.projectName.replace(/[<>&`]/g, '');
  const safeSub = (th.headerSubtitle || '').replace(/[<>&`]/g, '');
  const safeBtnLabel = (th.buttonLabel || '状态栏').replace(/[<>&`]/g, '');
  const hostClass = 'mvu-miemie-status-host';
  const floatRootId = 'mvu-miemie-float-root';
  const styleId = 'mvu-miemie-status-style';
  const bgCss = th.bgImage
    ? `.${hostClass} .ms-box::before, #${floatRootId} .ms-box::before { content: ""; position: absolute; inset: -${th.bgBlur * 2}px; background-image: url(${safeCssUrlLiteral(th.bgImage)}); background-size: ${th.bgFit}; background-position: ${th.bgPosition}; background-repeat: no-repeat; filter: blur(${th.bgBlur}px); z-index: 0; pointer-events: none; }\n.${hostClass} .ms-box::after, #${floatRootId} .ms-box::after { content: ""; position: absolute; inset: 0; background: ${dimOverlayRgba}; z-index: 1; pointer-events: none; }\n`
    : '';
  const escapedCustomCss = (th.customCss || '').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  const useCustomCanvas = Boolean(bp.customPanel?.enabled && bp.customPanel.pages.length > 0);
  const customCanvasCss = useCustomCanvas
    ? buildCustomPanelRuntimeCss(`.${hostClass}`, th, cardBgRgba) + '\n' + buildCustomPanelRuntimeCss(`#${floatRootId}`, th, cardBgRgba)
    : '';
  const customCanvasJs = useCustomCanvas ? buildCustomPanelRuntimeJs(bp.customPanel) : '';

  const floatingOverlayCss = `
#${floatRootId} { position: fixed; inset: 0; pointer-events: none; z-index: 99980; font-family: ${fontFamily}; font-size: 12.5px; color: ${th.textColor}; }
#${floatRootId} .ms-float-trigger { position: fixed; pointer-events: auto; z-index: 99985; ${buildFloatingPosCss(th)} }
#${floatRootId} .ms-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.48); backdrop-filter: blur(3px); pointer-events: auto; z-index: 99982; }
#${floatRootId} .ms-backdrop[hidden] { display: none; }
#${floatRootId} .ms-panel-wrap { position: fixed; pointer-events: auto; z-index: 99986; max-height: calc(100vh - 36px); overflow-y: auto; }
#${floatRootId} .ms-panel-wrap[hidden] { display: none; }
#${floatRootId} .ms-panel-wrap.mode-floating_popup { width: min(${th.panelWidth}px, calc(100vw - 28px)); ${buildFloatingPosCss(th)} margin-bottom: ${th.buttonSize + 14}px; }
#${floatRootId} .ms-panel-wrap.mode-center_modal { width: min(${th.panelWidth}px, calc(100vw - 32px)); left: 50%; top: 50%; transform: translate(-50%, -50%); }
#${floatRootId} .ms-panel-wrap.mode-side_drawer { width: min(${th.panelWidth}px, 92vw); top: 0; right: 0; bottom: 0; max-height: 100vh; }
#${floatRootId} .ms-panel-wrap.mode-side_drawer .ms-box { min-height: 100%; border-radius: ${th.radius}px 0 0 ${th.radius}px; }
`;

  return `// 酒馆助手 -> 角色脚本 -> 名称：变量状态栏
// 自定义面板形态（${PANEL_MODES[effectivePanelMode]?.label || effectivePanelMode}）+ 自定义图片按钮版（${BUTTON_SHAPES[th.buttonShape]?.label || th.buttonShape}）
// 兼容咩卡约定：楼底模式跳过 0 楼与 <opening> 开场；-1 与空串显示「待确定」，空列表自动隐藏。

const HOST_CLASS = '${hostClass}';
const FLOAT_ROOT_ID = '${floatRootId}';
const STYLE_ID = '${styleId}';
const IS_FLOATING = ${isFloatingMode ? 'true' : 'false'};
const PANEL_MODE = ${jsStr(effectivePanelMode)};
const PANEL_DEFAULT_OPEN = ${th.panelDefaultOpen ? 'true' : 'false'};
const SHOW_TRIGGER_BTN = ${th.showTriggerButton ? 'true' : 'false'};
const BTN_DRAGGABLE = ${th.buttonDraggable ? 'true' : 'false'};
const BTN_LABEL = ${jsStr(safeBtnLabel)};
const BTN_IMAGE = ${jsStr(th.buttonImage || '')};
const BTN_SHOW_LABEL = ${showLabelInside ? 'true' : 'false'};
const CARD_TITLE = ${jsStr(safeTitle)};
const CARD_SUBTITLE = ${jsStr(safeSub)};
const AVATAR_IMG = ${jsStr(th.avatarImage || '')};
const SPEC = ${JSON.stringify(renderSpec)};

const STYLE_CSS = \`
.${hostClass} { margin-top: 10px; font-family: ${fontFamily}; font-size: 12.5px; color: ${th.textColor}; }
.${hostClass} .ms-trigger-row { display: flex; justify-content: ${inlineJustify}; margin-bottom: 7px; }
${buildButtonStyleCss(`.${hostClass} .ms-trigger-btn, #${floatRootId} .ms-trigger-btn`, th, cardBgRgba)}
.${hostClass} .ms-box, #${floatRootId} .ms-box { position: relative; overflow: hidden; background: ${panelBgRgba}; border: 1px solid ${th.borderColor}; border-radius: ${th.radius}px; padding: 11px 13px; box-shadow: 0 8px 26px rgba(0,0,0,0.42); }
.${hostClass} .ms-box[hidden] { display: none; }
${bgCss}.${hostClass} .ms-inner, #${floatRootId} .ms-inner { position: relative; z-index: 2; }
.${hostClass} .ms-head, #${floatRootId} .ms-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 7px; margin-bottom: 9px; border-bottom: 1px solid ${th.borderColor}; cursor: pointer; user-select: none; }
.${hostClass} .ms-head-l, #${floatRootId} .ms-head-l { display: flex; align-items: center; gap: 9px; min-width: 0; }
.${hostClass} .ms-avatar, #${floatRootId} .ms-avatar { width: ${th.avatarSize}px; height: ${th.avatarSize}px; border-radius: ${Math.min(12, Math.max(6, Math.round(th.radius * 0.8)))}px; object-fit: cover; border: 1.5px solid ${th.accent}; box-shadow: 0 2px 8px rgba(0,0,0,0.35); flex-shrink: 0; }
.${hostClass} .ms-title, #${floatRootId} .ms-title { font-weight: 700; font-size: 13.5px; color: ${th.textColor}; }
.${hostClass} .ms-sub, #${floatRootId} .ms-sub { font-size: 11px; color: ${th.mutedColor}; margin-top: 1px; }
.${hostClass} .ms-badge, #${floatRootId} .ms-badge { font-size: 11px; color: ${th.accent}; border: 1px solid ${th.borderColor}; background: ${cardBgRgba}; padding: 2px 8px; border-radius: 999px; flex-shrink: 0; }
.${hostClass} .ms-grid, #${floatRootId} .ms-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
.${hostClass} .ms-card, #${floatRootId} .ms-card { background: ${cardBgRgba}; border: 1px solid ${th.borderColor}; border-radius: ${Math.max(4, th.radius - 2)}px; padding: 8px 9px; backdrop-filter: blur(8px); }
.${hostClass} .ms-card-t, #${floatRootId} .ms-card-t { font-weight: 700; color: ${th.accent}; font-size: 12px; margin-bottom: 5px; }
.${hostClass} .ms-row, #${floatRootId} .ms-row { display: flex; justify-content: space-between; gap: 8px; padding: 2.5px 0; border-bottom: 1px dashed ${th.borderColor}; }
.${hostClass} .ms-row:last-child, #${floatRootId} .ms-row:last-child { border-bottom: none; }
.${hostClass} .ms-k, #${floatRootId} .ms-k { color: ${th.mutedColor}; flex-shrink: 0; }
.${hostClass} .ms-v, #${floatRootId} .ms-v { color: ${th.textColor}; text-align: right; word-break: break-word; }
.${hostClass} .ms-bar-w, #${floatRootId} .ms-bar-w { margin: 4px 0; }
.${hostClass} .ms-bar-t, #${floatRootId} .ms-bar-t { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 2px; }
.${hostClass} .ms-bar, #${floatRootId} .ms-bar { height: 6.5px; border-radius: 999px; background: rgba(128,128,128,0.22); overflow: hidden; }
.${hostClass} .ms-bar-f, #${floatRootId} .ms-bar-f { height: 100%; border-radius: 999px; background: linear-gradient(90deg, ${th.accent}, ${th.accent2}); }
.${hostClass} .ms-rec, #${floatRootId} .ms-rec { background: rgba(128,128,128,0.08); border: 1px solid ${th.borderColor}; border-radius: ${Math.max(4, th.radius - 4)}px; padding: 5px 7px; margin-top: 5px; }
.${hostClass} .ms-rec-t, #${floatRootId} .ms-rec-t { font-weight: 600; color: ${th.textColor}; margin-bottom: 3px; font-size: 12px; }
${floatingOverlayCss}${customCanvasCss}${escapedCustomCss}\`;

function doc() { try { return window.parent.document; } catch { return document; } }
function ensureStyle() {
  const d = doc();
  let st = d.getElementById(STYLE_ID);
  if (!st) {
    st = d.createElement('style');
    st.id = STYLE_ID;
    (d.head || d.documentElement).appendChild(st);
  }
  if (st.textContent !== STYLE_CSS) st.textContent = STYLE_CSS;
}
function textBox(id) { try { return doc().querySelector('#chat > .mes[mesid="' + id + '"] .mes_text'); } catch { return null; } }
function chatMessage(id) { try { const list = getChatMessages(id); return list && list[0] ? list[0] : null; } catch { return null; } }

function shouldMount(id) {
  const m = chatMessage(id);
  if (!m || m.role !== 'assistant') return false;
  if (id === 0) return false;
  if (/<\\/?opening>|\\[(?:[A-Z_]+_)?OPENING_FLOW\\]/i.test(String(m.message || ''))) return false;
  return true;
}

function readStat(id) {
  const msgId = id === undefined ? -1 : id;
  try { const m = Mvu.getMvuData({ type: 'message', message_id: msgId }); if (m && m.stat_data) return m.stat_data; } catch {}
  try { const v = getVariables({ type: 'message', message_id: msgId }); if (v && v.stat_data) return v.stat_data; } catch {}
  return {};
}

function unwrap(v) { return Array.isArray(v) && v.length === 2 && typeof v[1] === 'string' ? v[0] : v; }
function fmtVal(v, kind) {
  const x = unwrap(v);
  if (x === -1 || x === '' || x === null || x === undefined) return '待确定';
  if (kind === 'boolean') return x ? '是' : '否';
  return String(x);
}

function mk(d, tag, cls, txt) {
  const el = d.createElement(tag);
  if (cls) el.className = cls;
  if (txt !== undefined) el.textContent = String(txt);
  return el;
}

function buildTriggerButton(d, onClick) {
  const btn = mk(d, 'button', 'ms-trigger-btn');
  btn.type = 'button';
  btn.title = BTN_LABEL;
  if (BTN_IMAGE) {
    const img = d.createElement('img');
    img.className = 'mvu-btn-img';
    img.src = BTN_IMAGE;
    img.alt = BTN_LABEL;
    btn.appendChild(img);
  }
  if (BTN_SHOW_LABEL) {
    btn.appendChild(mk(d, 'span', 'mvu-btn-lbl', BTN_LABEL));
  }
  btn.addEventListener('click', onClick);
  return btn;
}

function renderNode(d, parent, spec, val) {
  const v = unwrap(val);
  if (spec.kind === 'group') {
    const sub = mk(d, 'div', 'ms-rec');
    sub.appendChild(mk(d, 'div', 'ms-rec-t', spec.name));
    const obj = v && typeof v === 'object' ? v : {};
    for (const c of spec.children || []) renderNode(d, sub, c, obj[c.key]);
    parent.appendChild(sub);
    return;
  }
  if (spec.kind === 'record' || spec.kind === 'preaudit') {
    const rec = v && typeof v === 'object' ? v : {};
    const keys = Object.keys(rec);
    if (keys.length === 0) return;
    const box = mk(d, 'div', 'ms-rec');
    box.appendChild(mk(d, 'div', 'ms-rec-t', spec.name + ' (' + keys.length + ')'));
    for (const k of keys) {
      const item = mk(d, 'div', 'ms-rec');
      item.appendChild(mk(d, 'div', 'ms-rec-t', k));
      const iv = unwrap(rec[k]);
      if (spec.children && spec.children.length > 0 && iv && typeof iv === 'object') {
        for (const c of spec.children) renderNode(d, item, c, iv[c.key]);
      } else {
        item.appendChild(mk(d, 'div', 'ms-v', fmtVal(iv, 'text')));
      }
      box.appendChild(item);
    }
    parent.appendChild(box);
    return;
  }
  if (spec.kind === 'number' && spec.min !== null && spec.max !== null && spec.max > spec.min && v !== -1 && v != null) {
    const num = Number(v);
    if (Number.isFinite(num)) {
      const pct = Math.max(0, Math.min(100, ((num - spec.min) / (spec.max - spec.min)) * 100));
      const wrap = mk(d, 'div', 'ms-bar-w');
      const top = mk(d, 'div', 'ms-bar-t');
      top.appendChild(mk(d, 'span', 'ms-k', spec.name));
      top.appendChild(mk(d, 'span', 'ms-v', num + ' / ' + spec.max));
      const bar = mk(d, 'div', 'ms-bar');
      const fill = mk(d, 'div', 'ms-bar-f');
      fill.style.width = pct.toFixed(1) + '%';
      bar.appendChild(fill);
      wrap.appendChild(top);
      wrap.appendChild(bar);
      parent.appendChild(wrap);
      return;
    }
  }
  const row = mk(d, 'div', 'ms-row');
  row.appendChild(mk(d, 'span', 'ms-k', spec.name));
  row.appendChild(mk(d, 'span', 'ms-v', fmtVal(v, spec.kind)));
  parent.appendChild(row);
}

function buildPanelBox(d, badgeText, onHeadClick) {
  const panel = mk(d, 'div', 'ms-box');
  const inner = mk(d, 'div', 'ms-inner');
  const head = mk(d, 'div', 'ms-head');
  const headL = mk(d, 'div', 'ms-head-l');
  if (AVATAR_IMG) {
    const img = d.createElement('img');
    img.className = 'ms-avatar';
    img.src = AVATAR_IMG;
    img.alt = '';
    headL.appendChild(img);
  }
  const titleWrap = mk(d, 'div');
  titleWrap.appendChild(mk(d, 'div', 'ms-title', CARD_TITLE + ' · 状态栏'));
  if (CARD_SUBTITLE) titleWrap.appendChild(mk(d, 'div', 'ms-sub', CARD_SUBTITLE));
  headL.appendChild(titleWrap);
  head.appendChild(headL);
  head.appendChild(mk(d, 'span', 'ms-badge', badgeText));
  const grid = mk(d, 'div', 'ms-grid');
  head.addEventListener('click', () => onHeadClick(grid));
  inner.appendChild(head);
  inner.appendChild(grid);
  panel.appendChild(inner);
  return { panel, grid };
}

function fillGrid(d, grid, stat, msgId, onMutated) {
  if (typeof CUSTOM_PANEL === 'object' && CUSTOM_PANEL && CUSTOM_PANEL.enabled && CUSTOM_PANEL.pages.length > 0) {
    grid.style.display = 'block';
    cpRenderInto(d, grid, stat, msgId, onMutated);
    return;
  }
  grid.textContent = '';
  for (const topSpec of SPEC) {
    const val = stat[topSpec.key];
    if ((topSpec.kind === 'record' || topSpec.kind === 'preaudit') && (!val || Object.keys(val).length === 0)) continue;
    const card = mk(d, 'div', 'ms-card');
    card.appendChild(mk(d, 'div', 'ms-card-t', topSpec.name));
    if (topSpec.kind === 'group') {
      const obj = val && typeof val === 'object' ? val : {};
      for (const c of topSpec.children || []) renderNode(d, card, c, obj[c.key]);
    } else {
      renderNode(d, card, topSpec, val);
    }
    grid.appendChild(card);
  }
}
${customCanvasJs}

// ---- Mode A: Floating / Modal / Drawer ----
function mountFloating() {
  ensureStyle();
  const d = doc();
  let root = d.getElementById(FLOAT_ROOT_ID);
  if (!root) {
    root = mk(d, 'div');
    root.id = FLOAT_ROOT_ID;

    const backdrop = mk(d, 'div', 'ms-backdrop');
    backdrop.hidden = true;

    const wrap = mk(d, 'div', 'ms-panel-wrap mode-' + PANEL_MODE);
    wrap.hidden = !PANEL_DEFAULT_OPEN;
    const setOpen = (open) => {
      wrap.hidden = !open;
      backdrop.hidden = !(open && (PANEL_MODE === 'center_modal' || PANEL_MODE === 'side_drawer'));
    };
    backdrop.addEventListener('click', () => setOpen(false));

    const { panel } = buildPanelBox(d, '✕ 收起', () => setOpen(false));
    wrap.appendChild(panel);

    let dragged = false;
    const trig = buildTriggerButton(d, () => {
      if (dragged) { dragged = false; return; }
      setOpen(wrap.hidden);
    });
    trig.classList.add('ms-float-trigger');

    if (BTN_DRAGGABLE) {
      let down = false, sx = 0, sy = 0, ol = 0, ot = 0;
      trig.addEventListener('mousedown', (ev) => {
        down = true; dragged = false;
        const r = trig.getBoundingClientRect();
        sx = ev.clientX; sy = ev.clientY; ol = r.left; ot = r.top;
      });
      d.addEventListener('mousemove', (ev) => {
        if (!down) return;
        if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4) dragged = true;
        if (!dragged) return;
        trig.style.left = Math.max(6, Math.min(d.defaultView.innerWidth - trig.offsetWidth - 6, ol + ev.clientX - sx)) + 'px';
        trig.style.top = Math.max(6, Math.min(d.defaultView.innerHeight - trig.offsetHeight - 6, ot + ev.clientY - sy)) + 'px';
        trig.style.right = 'auto';
        trig.style.bottom = 'auto';
        trig.style.transform = 'none';
      });
      d.addEventListener('mouseup', () => { down = false; });
    }

    root.appendChild(backdrop);
    root.appendChild(wrap);
    root.appendChild(trig);
    d.body.appendChild(root);
    setOpen(PANEL_DEFAULT_OPEN);
  }
  refreshFloating();
}

function refreshFloating() {
  const d = doc();
  const root = d.getElementById(FLOAT_ROOT_ID);
  if (!root) return;
  const stat = readStat(-1);
  const ready = stat && typeof stat === 'object' && Object.keys(stat).length > 0;
  root.hidden = !ready;
  if (!ready) return;
  const grid = root.querySelector('.ms-grid');
  if (grid) fillGrid(d, grid, stat, -1, refreshFloating);
}

// ---- Mode B: Inline Floor Bottom (Miemie Classic) ----
function hostOf(id) { try { return doc().querySelector('.' + HOST_CLASS + '[data-message-id="' + id + '"]'); } catch { return null; } }

function renderHost(host, id) {
  const d = doc();
  const stat = readStat(id);
  const ready = stat && typeof stat === 'object' && Object.keys(stat).length > 0;
  host.hidden = !ready;
  if (!ready) return;
  const grid = host.querySelector('.ms-grid');
  if (grid) fillGrid(d, grid, stat, id, () => renderHost(host, id));
}

function mount(id) {
  if (IS_FLOATING) { mountFloating(); return; }
  id = Number(id);
  ensureStyle();
  const box = textBox(id);
  if (!box) return;
  const old = hostOf(id);
  if (!shouldMount(id)) { if (old) old.remove(); return; }
  if (old && old.parentNode === box && box.lastElementChild === old) { renderHost(old, id); return; }
  if (old) old.remove();

  const d = doc();
  const host = mk(d, 'div', HOST_CLASS);
  host.setAttribute('data-message-id', String(id));
  const { panel } = buildPanelBox(d, '点击折叠/展开', (grid) => { grid.hidden = !grid.hidden; });
  if (SHOW_TRIGGER_BTN || !PANEL_DEFAULT_OPEN) {
    panel.hidden = !PANEL_DEFAULT_OPEN;
    const row = mk(d, 'div', 'ms-trigger-row');
    row.appendChild(buildTriggerButton(d, () => { panel.hidden = !panel.hidden; }));
    host.appendChild(row);
  }
  host.appendChild(panel);
  box.appendChild(host);
  renderHost(host, id);
}

function mountAll() {
  if (IS_FLOATING) { mountFloating(); return; }
  let last = -1;
  try { last = getLastMessageId(); } catch {}
  for (let i = 0; i <= last; i++) mount(i);
}

function refreshAll() {
  if (IS_FLOATING) { refreshFloating(); return; }
  doc().querySelectorAll('.' + HOST_CLASS).forEach((h) => {
    const id = Number(h.getAttribute('data-message-id'));
    if (Number.isFinite(id)) renderHost(h, id);
  });
}

$(async () => {
  try { await waitGlobalInitialized('Mvu'); } catch {}
  const ev = (typeof Mvu === 'object' && Mvu && Mvu.events) || {};
  const later = () => { setTimeout(refreshAll, 0); setTimeout(refreshAll, 600); };
  eventOn(ev.VARIABLE_UPDATE_ENDED || 'mag_variable_update_ended', later);
  eventOn(ev.VARIABLE_INITIALIZED || 'mag_variable_initiailized', later);
  eventOn(tavern_events.CHARACTER_MESSAGE_RENDERED, mount);
  eventOn(tavern_events.MESSAGE_UPDATED, mount);
  eventOn(tavern_events.MESSAGE_SWIPED, mount);
  eventOn(tavern_events.MESSAGE_DELETED, () => setTimeout(mountAll, 0));
  eventOn(tavern_events.CHAT_CHANGED, () => setTimeout(mountAll, 500));
  mountAll();
});

$(window).on('pagehide', () => {
  try {
    const d = doc();
    d.querySelectorAll('.' + HOST_CLASS).forEach((h) => h.remove());
    const fr = d.getElementById(FLOAT_ROOT_ID);
    if (fr) fr.remove();
  } catch {}
});`;
}

// 7. 4+1 Regex Scripts (SillyTavern compatible structure)
export function generateRegexScripts(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const removePattern = bp.meta.useConflictSafeRegex
    ? '/<(update(?:variable)?)>([\\s\\S]*?)<\\/\\1>/gi'
    : '/<(update(?:variable)?)>(?:(?!.*<\\/\\1>)(?:(?!<\\1>).)*$|(?:(?!<\\1>).)*<\\/\\1?>)/gsi';
  const isScriptFloor = bp.meta.statusMountMode === 'script_floor';

  const scripts = [
    {
      id: 'mvu-remove-update',
      scriptName: '[不发送]去除变量更新',
      findRegex: removePattern,
      replaceString: '',
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: bp.meta.hideUpdateBlockInDisplay,
      promptOnly: true,
      runOnEdit: false,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: null,
      _guideNote: bp.meta.hideUpdateBlockInDisplay
        ? '已同时勾「仅影响显示+仅影响后端提示词」：彻底隐藏变量块（美化折叠正则不会生效）'
        : '推荐调试配置：仅勾「仅影响后端提示词」，保留下方美化折叠块方便检查 AI 输出',
    },
    {
      id: 'mvu-remove-placeholder',
      scriptName: '[不发送]界面占位符',
      findRegex: isScriptFloor ? '/<StatusPlaceHolderImpl\\s*\\/?>/gi' : '<StatusPlaceHolderImpl/>',
      replaceString: '',
      trimStrings: [],
      placement: isScriptFloor ? [1, 2] : [2],
      disabled: false,
      markdownOnly: isScriptFloor,
      promptOnly: true,
      runOnEdit: true,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: bp.meta.placeholderMaxDepth > 0 ? bp.meta.placeholderMaxDepth : null,
      _guideNote: isScriptFloor
        ? '咩卡脚本直挂模式：同时隐藏显示与不发送占位符（不靠占位符渲染状态栏）'
        : `最大深度设为 ${bp.meta.placeholderMaxDepth || '无限'}（教程推荐 2~3，防止长对话累积卡顿）`,
    },
    {
      id: 'mvu-beautify-updating',
      scriptName: '[美化]变量更新中',
      findRegex: '/<(update(?:variable)?)>(?!.*<\\/\\1>)\\s*((?:(?!<\\1>).)*)\\s*$/gsi',
      replaceString:
        `<div style="width:92%;margin:12px auto;"><details style="background:${hexToRgba(bp.theme.panelBg, 0.92)};border:1px solid ${bp.theme.borderColor};border-radius:${bp.theme.radius}px;padding:8px 12px;color:${bp.theme.textColor};"><summary style="cursor:pointer;font-weight:600;color:${bp.theme.accent};">⏳ 变量更新解析中...</summary><pre style="white-space:pre-wrap;font-size:12px;margin-top:8px;color:${bp.theme.mutedColor};">$2</pre></details></div>`,
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
      runOnEdit: false,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: null,
      _guideNote: '随 AI 流式输出尚未闭合时折叠显示（自动同步你的自定义主题配色）',
    },
    {
      id: 'mvu-beautify-complete',
      scriptName: '[美化]完整变量更新',
      findRegex: '/<(update(?:variable)?)>\\s*((?:(?!<\\1>).)*)\\s*<\\/\\1>/gsi',
      replaceString:
        `<div style="width:92%;margin:12px auto;"><details style="background:${hexToRgba(bp.theme.panelBg, 0.92)};border:1px solid ${bp.theme.borderColor};border-radius:${bp.theme.radius}px;padding:8px 12px;color:${bp.theme.textColor};"><summary style="cursor:pointer;font-weight:600;color:${bp.theme.accent2};">✅ 本轮变量更新记录（点击展开排查）</summary><pre style="white-space:pre-wrap;font-size:12px;margin-top:8px;color:${bp.theme.mutedColor};">$2</pre></details></div>`,
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
      runOnEdit: false,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: null,
      _guideNote: '变量块闭合后（含额外模型回写）折叠显示（自动同步你的自定义主题配色）',
    },
  ];

  if (!isScriptFloor && bp.meta.includeStatusBarRegex) {
    scripts.push({
      id: 'mvu-status-bar',
      scriptName: 'MVU状态栏',
      findRegex: '<StatusPlaceHolderImpl/>',
      replaceString: '```html\n' + generateStatusBarHtml(bp) + '\n```',
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
      runOnEdit: false,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: null,
      _guideNote: '把强制注入的占位符替换为动态 DOM 状态栏（必须保留首尾三个反引号 ```html ... ```）',
    });
  }

  return scripts;
}

// 8. Worldbook 5 Entries Bundle
export function generateWorldbookEntries(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const baseOrder = bp.meta.baseOrderOffset || 900;
  return [
    {
      comment: '[initvar]变量初始化勿开',
      enabled: false,
      constant: true,
      position: 'after_char',
      depth: 4,
      order: baseOrder - 1,
      content: generateInitvarYaml(bp),
      note: '必须保持关闭！进新聊天时由 MVU 自动读取写入初值。',
    },
    {
      comment: '变量列表',
      enabled: true,
      constant: true,
      position: 'at_depth',
      role: 'system',
      depth: 0,
      order: baseOrder,
      content: generateVariableListEntry(),
      note: '常驻开启，把 stat_data 喂给正文 AI 与变量 AI（order 排在 @D 0 最末尾：更新规则 > 输出格式 > 变量列表）。',
    },
    {
      comment: '[mvu_update]变量输出格式',
      enabled: true,
      constant: true,
      position: 'at_depth',
      role: 'system',
      depth: 0,
      order: baseOrder + 1,
      content: generateOutputFormat(bp),
      note: '内含 valid_paths 白名单与改造后的中文逐条诘问 <Analysis>。',
    },
    {
      comment: '[mvu_update]变量更新规则',
      enabled: true,
      constant: true,
      position: 'at_depth',
      role: 'system',
      depth: 0,
      order: baseOrder + 2,
      content: generateUpdateRules(bp),
      note: '额外模型解析时仅发给变量 AI；随 AI 模式下正文 AI 也会收到。',
    },
    {
      comment: '[mvu_update]变量输出格式强调',
      enabled: bp.meta.updateMode === 'inline_ai',
      constant: true,
      position: 'at_depth',
      role: 'system',
      depth: 0,
      order: baseOrder + 3,
      content: generateFormatEmphasisEntry(),
      note: bp.meta.updateMode === 'inline_ai'
        ? '当前为【随AI输出】模式：已启用，防止正文 AI 忘记输出变量块。'
        : '当前为【额外模型解析】模式：已关闭，防止漏给正文 AI 导致双重变量块。',
    },
  ];
}

// 9. Advanced Trick 1: Frontend Write Back to MVU
export function generateFrontendWriteSnippet(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const leaves = collectFlatLeaves(bp.blocks).filter((x) => !x.isCollection && x.block.access !== 'readonly');
  const targets =
    bp.frontendWriteTargets.length > 0
      ? bp.frontendWriteTargets.filter((t) => t.path)
      : leaves.slice(0, 3).map((l) => ({
          path: l.dotPath,
          sampleValue: l.block.defaultValue,
        }));

  const setLines = targets.length
    ? targets.map((t) => `  _.set(data.stat_data, ${jsStr(t.path)}, ${JSON.stringify(t.sampleValue)});`)
    : [`  _.set(data.stat_data, '主角.状态值.血量', 80);`];

  return `// 【进阶骚操作 1：前端直接写入 MVU 后端】
// 适用场景：开局捏人界面 / 玩家自定义面板点击“确认生效”，直接写入当前楼层，无需指望首轮 AI 自己解析
async function applyCustomValuesToMvu(overrides = {}) {
  const p = window.parent || window;
  const ctx = p.SillyTavern.getContext();
  const msgId = ctx.chat.length - 1;

  // 1. 读取当前消息楼层的完整 MVU 数据
  const data = p.Mvu.getMvuData({ type: 'message', message_id: msgId });
  if (!data || !data.stat_data) {
    throw new Error('MVU 数据尚未初始化，请确认已新开聊天并加载了 MVU 框架');
  }

  // 2. 用 lodash _.set 修改目标路径（路径与 Zod Schema 一字不差）
${setLines.join('\n')}
  for (const [dotPath, val] of Object.entries(overrides)) {
    _.set(data.stat_data, dotPath, val);
  }

  // 3. 整包替换写回（会自动触发 Zod 校验与限幅）
  await p.Mvu.replaceMvuData(data, { type: 'message', message_id: msgId });
  return data.stat_data;
}`;
}

// 10. Advanced Trick 2: Pre-audit Queue Frontend Submission Snippet
export function generatePreauditSnippet(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const preaudits = collectFlatLeaves(bp.blocks).filter((x) => x.block.kind === 'preaudit');
  if (preaudits.length === 0) {
    return `// 当前积木板里还没有添加【预审核队列】积木。\n// 提示：在「积木搭变量」左侧点击蓝青色的「预审核队列」积木后，这里会自动生成完整的前端提交代码。`;
  }
  const first = preaudits[0];
  const sampleObj = {};
  for (const c of first.block.children || []) {
    sampleObj[prefixedKey(c)] = c.defaultValue ?? '';
  }

  return `// 【进阶骚操作 2：MVU 预审核队列前端提交】
// 对应队列路径：${first.dotPath}  ->  审核通过后由 AI insert 至 ${first.block.targetPath} 并 remove 待审项
async function submitToPreauditQueue(itemName, payload) {
  const name = String(itemName || '').trim();
  if (!name) throw new Error('请输入自定义名称');

  const p = window.parent || window;
  const msgId = p.SillyTavern.getContext().chat.length - 1;
  const data = p.Mvu.getMvuData({ type: 'message', message_id: msgId });
  if (!data || !data.stat_data) throw new Error('MVU 数据未就绪');

  const entry = Object.assign(${JSON.stringify(sampleObj, null, 2).replace(/\n/g, '\n  ')}, payload, {
    提交时间: new Date().toLocaleTimeString(),
  });

  // 写入预审核队列，下一轮变量 AI 会按 <Analysis> 逐条诘问进行审核
  _.set(data.stat_data, ${jsStr(first.dotPath)} + '.' + name, entry);
  await p.Mvu.replaceMvuData(data, { type: 'message', message_id: msgId });
}`;
}

// 11. Advanced Trick 3: JS Auto Worldbook Controller ("进阶 EJS")
export function generateAdvancedEjsScript(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const validRules = bp.ejsRules.filter((r) => r.path && r.entryName);
  const managedNames = Array.from(new Set(validRules.map((r) => r.entryName)));

  function buildExpr(rule) {
    const segs = rule.path.split('.').filter(Boolean);
    const getter = segs.reduce((acc, s) => `${acc}?.[${jsStr(s)}]`, 'stat');
    const numVal = Number(rule.value);
    const isNumericOp = ['>=', '<=', '>', '<'].includes(rule.operator) && Number.isFinite(numVal);
    if (rule.operator === 'includes') {
      return `String(${getter} ?? '').includes(${jsStr(rule.value)})`;
    }
    if (isNumericOp) {
      return `Number(${getter}) ${rule.operator} ${numVal}`;
    }
    if (rule.value === 'true' || rule.value === 'false') {
      return `Boolean(${getter}) ${rule.operator} ${rule.value}`;
    }
    return `${getter} ${rule.operator} ${jsStr(rule.value)}`;
  }

  const ruleLines = validRules.length
    ? validRules.map(
        (r) => `  if (${buildExpr(r)}) enable.add(${jsStr(r.entryName)});${r.note ? ` // ${r.note}` : ''}`,
      )
    : [`  // 示例：if (stat?.["世界"]?.["阶段"] === "秩序期") enable.add("阶段一/基础规则");`];

  const managedList = managedNames.length
    ? managedNames.map((n) => `  ${jsStr(n)},`).join('\n')
    : `  // "阶段一/基础规则",`;

  return `// 【进阶骚操作 3：JS 全自动控制世界书条目（进阶 EJS）】
// 放在：酒馆助手 -> 角色脚本（替代难懂易错的传统 EJS 装饰器，蓝绿灯开关一目了然）
// 特性：只动 MANAGED_ENTRIES 受管条目 + _runningPromise/_pendingSwitch 防重入并发锁

const WORLDBOOK_NAME = ${jsStr(bp.meta.worldbookName)};
const MANAGED_ENTRIES = new Set([
${managedList}
]);

let _runningPromise = null;
let _pendingSwitch = false;

async function runSwitchOnce() {
  if (!MANAGED_ENTRIES.size) return;

  // 1. 读取最新楼层的 MVU 状态
  const d = Mvu.getMvuData({ type: 'message', message_id: -1 });
  const stat = d?.stat_data || {};

  // 2. 按积木规则计算本轮应启用的世界书条目清单
  const enable = new Set();
${ruleLines.join('\n')}

  // 3. 拉取世界书并只修改受管条目的 enabled 开关
  const entries = await TavernHelper.getWorldbook(WORLDBOOK_NAME);
  if (!Array.isArray(entries)) return;

  let changed = false;
  for (const e of entries) {
    if (!MANAGED_ENTRIES.has(e.name)) continue;
    const nextEnabled = enable.has(e.name);
    if (e.enabled !== nextEnabled) {
      e.enabled = nextEnabled;
      changed = true;
    }
  }
  if (!changed) return;

  // 4. 写回世界书（如果在 iframe 内触发，请改用父窗口执行 TavernHelper.replaceWorldbook）
  await TavernHelper.replaceWorldbook(WORLDBOOK_NAME, entries);
}

async function autoSwitch() {
  if (_runningPromise) {
    _pendingSwitch = true;
    return _runningPromise;
  }
  _runningPromise = (async () => {
    try {
      do {
        _pendingSwitch = false;
        await runSwitchOnce();
      } while (_pendingSwitch);
    } finally {
      _runningPromise = null;
    }
  })();
  return _runningPromise;
}

// 监听 MVU 变量更新完成与聊天切换事件
$(() => {
  autoSwitch();
  if (typeof eventOn === 'function' && Mvu?.events?.VARIABLE_UPDATE_ENDED) {
    eventOn(Mvu.events.VARIABLE_UPDATE_ENDED, () => autoSwitch());
  }
});`;
}

// Master generator returning all artifacts in one call
export function generateAllArtifacts(blueprint) {
  const bp = normalizeBlueprint(blueprint);
  return {
    blueprint: bp,
    mvuLoaderJs: generateMvuLoader(bp),
    zodSchemaJs: generateZodSchema(bp),
    initvarYaml: generateInitvarYaml(bp),
    variableListEntry: generateVariableListEntry(),
    updateRulesEntry: generateUpdateRules(bp),
    outputFormatEntry: generateOutputFormat(bp),
    formatEmphasisEntry: generateFormatEmphasisEntry(),
    worldbookEntries: generateWorldbookEntries(bp),
    regexScripts: generateRegexScripts(bp),
    statusBarHtml: generateStatusBarHtml(bp),
    floorStatusScriptJs: generateFloorStatusScript(bp),
    frontendWriteJs: generateFrontendWriteSnippet(bp),
    preauditFrontendJs: generatePreauditSnippet(bp),
    advancedEjsJs: generateAdvancedEjsScript(bp),
    validPathsList: collectValidPathLines(bp.blocks),
  };
}

// Built-in小白 starter templates
export const PRESET_BLUEPRINTS = {
  miemie: {
    label: '🐑 咩系沙盒卡标准适配模板',
    desc: '首轮定值(-1待定) + 无等级熟练度 + 脚本直挂楼底跳过0楼与<opening>',
    blueprint: normalizeBlueprint({
      meta: {
        projectName: '咩系沙盒卡_MVU版',
        worldbookName: '咩系沙盒世界书',
        cdn: 'testingcf',
        updateMode: 'extra_model',
        analysisLang: 'zh',
        analysisMaxWords: 280,
        placeholderMaxDepth: 2,
        miemieMode: true,
        useFirstTurnInit: true,
        statusMountMode: 'script_floor',
        disableMiemieXmlStatus: true,
        baseOrderOffset: 900,
      },
      blocks: [
        {
          id: 'mm_world',
          kind: 'group',
          name: '世界',
          children: [
            { id: 'mm_time', kind: 'text', name: '当前时间', defaultValue: '', rule: '随剧情与转场合理推进 禁静止' },
            { id: 'mm_loc', kind: 'text', name: '当前位置', defaultValue: '', rule: '精确至具体场所，移动即时replace' },
            { id: 'mm_arc', kind: 'text', name: '当前篇章', defaultValue: '', rule: '仅主线进入新卷/新阶段时replace' },
          ],
        },
        {
          id: 'mm_hero',
          kind: 'group',
          name: '主角',
          children: [
            { id: 'mm_id', kind: 'text', name: '姓名与身份', defaultValue: '', rule: '首轮按玩家设定定值，仅官方编入或身份实质变更时改' },
            { id: 'mm_body', kind: 'number', name: '身体状态', defaultValue: -1, min: 0, max: 100, integer: true, pendingAllowed: true, rule: '健康>80 轻伤40~80 重伤<30 濒死<10' },
            { id: 'mm_energy', kind: 'number', name: '精力资源', defaultValue: -1, min: 0, max: 100, integer: true, pendingAllowed: true, rule: '行动/施法消耗 休整恢复' },
            { id: 'mm_money', kind: 'number', name: '所持资金', defaultValue: -1, min: 0, max: 9999999, integer: true, pendingAllowed: true, rule: '交易/酬劳实算变动 禁负数' },
          ],
        },
        {
          id: 'mm_skills',
          kind: 'record',
          name: '技能熟练度',
          keyLabel: '技能名',
          rule: '无等级与EXP：仅按 入门/熟练/精通 体现成长',
          children: [
            { id: 'mms_lv', kind: 'enum', name: '熟练度', options: ['入门', '熟练', '精通'], defaultValue: '入门' },
            { id: 'mms_note', kind: 'text', name: '掌握说明', defaultValue: '' },
          ],
        },
        {
          id: 'mm_bag',
          kind: 'record',
          name: '随身物品',
          keyLabel: '物品名',
          rule: '获得insert 消耗归零remove 数量变动replace/delta 禁整表覆盖',
          children: [
            { id: 'mmb_cnt', kind: 'number', name: '数量', defaultValue: 1, min: 0, max: 999, integer: true },
            { id: 'mmb_desc', kind: 'text', name: '状态说明', defaultValue: '' },
          ],
        },
        {
          id: 'mm_npc',
          kind: 'record',
          name: '人物关系',
          keyLabel: '人物名',
          rule: '只录入玩家真实接触过的人物 陌生人不预填',
          children: [
            { id: 'mmn_pres', kind: 'enum', name: '在场状态', options: ['在场', '离场'], defaultValue: '在场' },
            { id: 'mmn_aff', kind: 'number', name: '好感度', defaultValue: -1, min: 0, max: 100, integer: true, pendingAllowed: true },
            { id: 'mmn_rel', kind: 'text', name: '关系与印象', defaultValue: '' },
          ],
        },
      ],
    }),
  },

  rpg: {
    label: 'RPG 冒险开荒（经典推荐）',
    desc: '世界时间地点 + 主角血量精力 + 装备/物品动态列表',
    blueprint: normalizeBlueprint({
      meta: {
        projectName: '异界冒险开荒卡',
        worldbookName: '异界冒险世界书',
        cdn: 'testingcf',
        updateMode: 'extra_model',
        analysisLang: 'zh',
        analysisMaxWords: 250,
        placeholderMaxDepth: 2,
      },
      blocks: [
        {
          id: 'g_world',
          kind: 'group',
          name: '世界',
          children: [
            { id: 'f_time', kind: 'text', name: '当前时间', defaultValue: '第1日 清晨 08:00', rule: '每次事件/移动/休息后合理推进 禁静止' },
            { id: 'f_loc', kind: 'text', name: '当前地点', defaultValue: '边境营地', rule: '随主角移动即时replace' },
            { id: 'f_phase', kind: 'enum', name: '世界阶段', options: ['和平期', '异变期', '灾厄期'], defaultValue: '和平期', rule: '仅在重大主线节点推进' },
          ],
        },
        {
          id: 'g_hero',
          kind: 'group',
          name: '主角',
          children: [
            {
              id: 'g_info',
              kind: 'group',
              name: '基本信息',
              children: [
                { id: 'f_name', kind: 'text', name: '姓名', defaultValue: '待初始化', rule: '首轮初始化后非特殊剧情禁改' },
                { id: 'f_rank', kind: 'enum', name: '冒险评级', options: ['E', 'D', 'C', 'B', 'A', 'S'], defaultValue: 'E', rule: '仅在公会正式评定后变更' },
                { id: 'f_gold', kind: 'number', name: '金币', defaultValue: 100, min: 0, max: 999999, integer: true, rule: '交易/奖赏用delta增减 禁负数' },
              ],
            },
            {
              id: 'g_stats',
              kind: 'group',
              name: '状态值',
              children: [
                { id: 'f_hp', kind: 'number', name: '血量', defaultValue: 100, min: 0, max: 100, integer: true, rule: '受伤/治疗用delta 归零触发重伤昏迷' },
                { id: 'f_mp', kind: 'number', name: '蓝量', defaultValue: 100, min: 0, max: 100, integer: true, rule: '施法消耗/休息恢复用delta' },
                { id: 'f_stamina', kind: 'number', name: '体力', defaultValue: 100, min: 0, max: 100, integer: true, rule: '长途奔波/战斗消耗用delta' },
                { id: 'f_san', kind: 'number', name: '精神稳定度', defaultValue: 100, min: 0, max: 100, integer: true, rule: '遭遇诡异/恐惧下降 归零触发失控' },
              ],
            },
            {
              id: 'r_bag',
              kind: 'record',
              name: '物品栏',
              keyLabel: '物品名称',
              rule: '获得insert 消耗归零remove 数量变动delta 单项更新禁全表覆盖',
              children: [
                { id: 'ri_cat', kind: 'enum', name: '类别', options: ['消耗品', '武器', '防具', '材料', '任务物品'], defaultValue: '消耗品' },
                { id: 'ri_cnt', kind: 'number', name: '数量', defaultValue: 1, min: 0, max: 999, integer: true },
                { id: 'ri_desc', kind: 'text', name: '简介', defaultValue: '' },
              ],
            },
          ],
        },
        {
          id: 'r_npcs',
          kind: 'record',
          name: '人物',
          keyLabel: '人物姓名',
          rule: '重要NPC出场insert 好感delta 离场仅改在场状态不随便remove',
          children: [
            { id: 'rn_present', kind: 'enum', name: '在场状态', options: ['在场', '离场'], defaultValue: '在场' },
            { id: 'rn_aff', kind: 'number', name: '好感度', defaultValue: 20, min: 0, max: 100, integer: true },
            { id: 'rn_rel', kind: 'text', name: '与主角关系', defaultValue: '初识' },
            { id: 'rn_mind', kind: 'text', name: '内心想法', defaultValue: '打量着眼前的人' },
          ],
        },
      ],
      ejsRules: [
        { id: 'ejs_1', path: '世界.世界阶段', operator: '===', value: '和平期', entryName: '阶段规则/和平期日常', note: '和平期激活城镇与委托规则' },
        { id: 'ejs_2', path: '世界.世界阶段', operator: '===', value: '灾厄期', entryName: '阶段规则/灾厄期生存惩罚', note: '灾厄期开启高危惩罚' },
      ],
      frontendWriteTargets: [
        { id: 'fw_1', path: '主角.基本信息.姓名', sampleValue: '艾伦' },
        { id: 'fw_2', path: '主角.基本信息.金币', sampleValue: 250 },
      ],
    }),
  },

  romance: {
    label: '恋爱养成（好感分阶段）',
    desc: '时间天气 + 角色情绪好感 + 关系阶段自动切换世界书',
    blueprint: normalizeBlueprint({
      meta: {
        projectName: '心动日常恋爱卡',
        worldbookName: '心动日常世界书',
        cdn: 'testingcf',
        updateMode: 'extra_model',
        analysisLang: 'zh',
        analysisMaxWords: 220,
        placeholderMaxDepth: 2,
      },
      blocks: [
        {
          id: 'g_env',
          kind: 'group',
          name: '环境',
          children: [
            { id: 'e_time', kind: 'text', name: '当前时间', defaultValue: '周五 17:30', rule: '随对话/转场合理推进' },
            { id: 'e_weather', kind: 'enum', name: '天气', options: ['晴朗', '微风', '小雨', '晚霞', '雪夜'], defaultValue: '晚霞', rule: '随时间与氛围变更' },
            { id: 'e_place', kind: 'text', name: '地点', defaultValue: '学校天台', rule: '移动时replace' },
          ],
        },
        {
          id: 'g_char',
          kind: 'group',
          name: '女主',
          children: [
            { id: 'c_aff', kind: 'number', name: '好感度', defaultValue: 25, min: 0, max: 100, integer: true, rule: '单轮变化幅度建议-5~+5 重大事件可±10' },
            { id: 'c_trust', kind: 'number', name: '信任度', defaultValue: 20, min: 0, max: 100, integer: true, rule: '兑现承诺/倾听上升 欺骗大幅下降' },
            { id: 'c_stage', kind: 'enum', name: '关系阶段', options: ['陌生', '熟悉', '暧昧', '恋人'], defaultValue: '陌生', rule: '好感达30/60/85且有对应剧情时晋升' },
            { id: 'c_mood', kind: 'text', name: '当前情绪', defaultValue: '有些拘谨', rule: '随本轮互动即时更新' },
            { id: 'c_outfit', kind: 'text', name: '当前穿着', defaultValue: '校服外套配百褶裙', rule: '换装或弄脏时更新' },
            { id: 'c_secret', kind: 'text', name: '隐藏心事', access: 'hidden', defaultValue: '其实偷偷记住了主角的生日', rule: '后台记录内心变化' },
          ],
        },
        {
          id: 'r_mem',
          kind: 'record',
          name: '重要回忆',
          keyLabel: '回忆标题',
          rule: '仅在重要约会/承诺/转折事件时insert',
          children: [
            { id: 'm_when', kind: 'text', name: '时间', defaultValue: '' },
            { id: 'm_note', kind: 'text', name: '经过', defaultValue: '' },
          ],
        },
      ],
      ejsRules: [
        { id: 'ejs_r1', path: '女主.好感度', operator: '>=', value: '60', entryName: '阶段人设/暧昧期表现', note: '好感达到60开启暧昧期人设' },
        { id: 'ejs_r2', path: '女主.关系阶段', operator: '===', value: '恋人', entryName: '阶段人设/恋人专属互动', note: '确立恋人关系后开启专属条目' },
      ],
    }),
  },

  apocalypse: {
    label: '末世生存（含预审核+进阶EJS）',
    desc: '完整演示帖子三大骚操作：开局写入 + 制造预审核队列 + JS 控世界书',
    blueprint: normalizeBlueprint({
      meta: {
        projectName: '缄默废土生存卡',
        worldbookName: '缄默废土世界书',
        cdn: 'testingcf',
        updateMode: 'extra_model',
        analysisLang: 'zh',
        analysisMaxWords: 320,
        placeholderMaxDepth: 2,
      },
      blocks: [
        {
          id: 'a_world',
          kind: 'group',
          name: '世界',
          children: [
            { id: 'a_day', kind: 'number', name: '生存天数', defaultValue: 1, min: 1, max: 9999, integer: true, rule: '跨过午夜delta +1' },
            { id: 'a_phase', kind: 'enum', name: '世界阶段', options: ['秩序期', '爆发期', '末世期'], defaultValue: '秩序期', rule: '按时间线节点推进' },
            { id: 'a_tech', kind: 'number', name: '科技树等级', access: 'readonly', defaultValue: 1, min: 1, max: 5, integer: true, rule: '仅由脚本或里程碑解锁，AI只读' },
          ],
        },
        {
          id: 'a_hero',
          kind: 'group',
          name: '主角',
          children: [
            { id: 'a_hp', kind: 'number', name: '生命值', defaultValue: 100, min: 0, max: 100, integer: true, rule: '战斗/感染扣除 医疗恢复' },
            { id: 'a_food', kind: 'number', name: '饱食度', defaultValue: 85, min: 0, max: 100, integer: true, rule: '每半日自然下降 进食恢复' },
            { id: 'a_water', kind: 'number', name: '水分', defaultValue: 85, min: 0, max: 100, integer: true, rule: '剧烈行动加快消耗' },
            {
              id: 'a_craft',
              kind: 'record',
              name: '已解锁产物',
              keyLabel: '产物名称',
              rule: '由预审配方审核通过后insert至此',
              children: [
                { id: 'ac_cat', kind: 'enum', name: '产出类别', options: ['食物与水', '医疗药品', '武器弹药', '工具零件', '载具配件'], defaultValue: '工具零件' },
                { id: 'ac_cost', kind: 'text', name: '消耗材料', defaultValue: '' },
                { id: 'ac_desc', kind: 'text', name: '效果描述', defaultValue: '' },
              ],
            },
          ],
        },
        {
          id: 'a_preaudit',
          kind: 'preaudit',
          name: '预审配方',
          keyLabel: '配方名称',
          targetPath: '/主角/已解锁产物',
          auditCriteria: '核对当前_科技树等级、庇护所设备与材料消耗是否合理；载具类须科技>=3',
          rule: '前端直接写入 AI每轮必查：通过则insert至/主角/已解锁产物并remove此项；不通过直接remove',
          children: [
            { id: 'pa_cat', kind: 'enum', name: '产出类别', options: ['食物与水', '医疗药品', '武器弹药', '工具零件', '载具配件'], defaultValue: '工具零件' },
            { id: 'pa_type', kind: 'enum', name: '产出类型', options: ['物品', '载具'], defaultValue: '物品' },
            { id: 'pa_desc', kind: 'text', name: '描述', defaultValue: '' },
            { id: 'pa_time', kind: 'text', name: '提交时间', defaultValue: '' },
          ],
        },
      ],
      ejsRules: [
        { id: 'ejs_a1', path: '世界.世界阶段', operator: '===', value: '秩序期', entryName: '大爆发前/规则-物资获取', note: '秩序期开启超市与正常物资规则' },
        { id: 'ejs_a2', path: '世界.世界阶段', operator: '===', value: '爆发期', entryName: '大爆发中/感染潮事件表', note: '爆发期切换感染潮事件' },
        { id: 'ejs_a3', path: '世界.世界阶段', operator: '===', value: '末世期', entryName: '末世期/废土掠夺与庇护所', note: '末世期启用庇护所攻防规则' },
      ],
      frontendWriteTargets: [
        { id: 'fw_a1', path: '世界.世界阶段', sampleValue: '秩序期' },
        { id: 'fw_a2', path: '主角.生命值', sampleValue: 100 },
      ],
    }),
  },

  blank: {
    label: '空白积木板（从零开始）',
    desc: '只保留一个「世界」分组，完全自由拼接',
    blueprint: normalizeBlueprint({
      meta: {
        projectName: '新建MVU角色卡',
        worldbookName: '新建世界书',
        cdn: 'testingcf',
        updateMode: 'extra_model',
        analysisLang: 'zh',
        analysisMaxWords: 250,
        placeholderMaxDepth: 2,
      },
      blocks: [
        {
          id: 'b_world',
          kind: 'group',
          name: '世界',
          children: [
            { id: 'b_time', kind: 'text', name: '当前时间', defaultValue: '第1天 上午', rule: '随剧情推进' },
          ],
        },
      ],
    }),
  },
};
