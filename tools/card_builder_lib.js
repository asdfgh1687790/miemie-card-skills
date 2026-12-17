#!/usr/bin/env node
'use strict';

/**
 * 咩咩大世界角色卡公共编译与打包底座 (tools/card_builder_lib.js)
 *
 * 全路径可配置（优先环境变量，缺省基于当前工作目录），无任何本机硬编码路径，开箱即用。
 * 环境变量（可选）：
 *   MIEMIE_REPO_DIR     各 IP 版本库目录（默认 ./各IP版本库）
 *   MIEMIE_LATEST_DIR   最新终版图卡目录（默认 ./最新卡_一键修理）
 *   MIEMIE_ST_DATA_DIR  SillyTavern 用户数据目录（如 .../SillyTavern/data/default-user；未设置则跳过自动同步酒馆）
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const REPO_DIR = process.env.MIEMIE_REPO_DIR || path.resolve(process.cwd(), '各IP版本库');
const LATEST_DIR = process.env.MIEMIE_LATEST_DIR || path.resolve(process.cwd(), '最新卡_一键修理');
const ST_DATA_DIR = process.env.MIEMIE_ST_DATA_DIR || '';
const ST_CHAR_DIR = ST_DATA_DIR ? path.join(ST_DATA_DIR, 'characters') : '';
const ST_WORLD_DIR = ST_DATA_DIR ? path.join(ST_DATA_DIR, 'worlds') : '';
const ST_THUMB_DIR = ST_DATA_DIR ? path.join(ST_DATA_DIR, 'thumbnails', 'avatar') : '';

function atomicWriteSync(destPath, data, encoding) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  if (encoding) fs.writeFileSync(tmpPath, data, encoding);
  else fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, destPath);
}

function isRegexString(str) {
  return typeof str === 'string' && /^\/.+\/[gimsuy]*$/.test(str.trim());
}

function parseSTRegex(str) {
  if (!isRegexString(str)) return null;
  const m = str.trim().match(/^\/(.+)\/([gimsuy]*)$/);
  if (!m) return { error: 'invalid regex syntax' };
  try {
    return new RegExp(m[1], m[2]);
  } catch (e) {
    return { error: e.message };
  }
}

function sanitizeTagName(name) {
  return String(name || '')
    .trim()
    .replace(/\//g, '_')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, '');
}

function expandNaturalAliases(keys) {
  const out = new Set();
  for (const raw of keys || []) {
    if (typeof raw !== 'string') continue;
    const k = raw.trim();
    if (!k) continue;
    out.add(k);
    if (!isRegexString(k)) {
      if (k.includes('_')) {
        out.add(k.replace(/_/g, '·'));
        out.add(k.replace(/_/g, ''));
      } else if (k.includes('·')) {
        out.add(k.replace(/·/g, ''));
      }
      if (/[()（）]/.test(k)) {
        out.add(k.replace(/\(/g, '（').replace(/\)/g, '）'));
        out.add(k.replace(/（/g, '(').replace(/）/g, ')'));
      }
    }
  }
  return Array.from(out);
}

function validateKeysSafe(label, keys, secondaryKeys = [], allowSingleChar = false) {
  const all = [...(keys || []), ...(secondaryKeys || [])];
  for (const k of all) {
    if (typeof k !== 'string' || !k.trim()) {
      throw new Error(`[${label}] 触发词含空值或非字符串: ${JSON.stringify(k)}`);
    }
    const ks = k.trim();
    if (isRegexString(ks)) {
      if (/\[[^\]]*\\p\{L\}/.test(ks)) {
        throw new Error(`[${label}] 触发正则含中文死锁 [^\\p{L}]: ${ks}`);
      }
      const r = parseSTRegex(ks);
      if (r && r.error) {
        throw new Error(`[${label}] 正则编译失败 (${r.error}): ${ks}`);
      }
    } else if (!allowSingleChar && ks.length === 1) {
      throw new Error(`[${label}] 严禁裸单字/单字母触发词 "${ks}"，请改用全名/称号或经实测的前后瞻正则`);
    }
    if (/story[·_]?scene/.test(ks)) {
      throw new Error(`[${label}] 严禁在触发词中锁死 <story_scene>: ${ks}`);
    }
  }
}

function makeEntry({
  id = 0,
  comment = '',
  content = '',
  keys = [],
  secondary_keys = [],
  constant = false,
  enabled = true,
  selective = true,
  insertion_order = 100,
  position = 'after_char',
  extPosition = null,
  depth = 4,
  role = 0,
  selectiveLogic = 0,
  group = '',
  group_override = false,
  group_weight = 100,
  exclude_recursion = false,
  prevent_recursion = false,
  delay_until_recursion = false,
  extensions = {},
}) {
  const finalKeys = constant ? [] : expandNaturalAliases(keys);
  const finalSec = Array.isArray(secondary_keys) ? secondary_keys.filter(Boolean) : [];
  const hasRegex = finalKeys.some(isRegexString) || finalSec.some(isRegexString);

  let numPos = extPosition;
  if (numPos === null || numPos === undefined) {
    if (position === 'before_char') numPos = 0;
    else if (position === 'at_depth') numPos = 4;
    else numPos = 1;
  }
  const topPos = numPos === 0 ? 'before_char' : 'after_char';

  if (!constant && finalKeys.length === 0) {
    throw new Error(`[makeEntry:${comment}] 非 constant 条目 keys 不可为空（会触发制卡台 nokey crit）`);
  }
  const stripped = String(content).replace(/\{\{(?:setvar|addvar)::[\s\S]*?\}\}/g, '').trim();
  if (enabled && numPos === 4 && stripped === '' && /\{\{(?:setvar|addvar)::/.test(content)) {
    throw new Error(`[makeEntry:${comment}] 纯 setvar 条目严禁放在 pos=4 (AtDepth)，请放 pos=1 (after_char)`);
  }

  return {
    id,
    keys: finalKeys,
    secondary_keys: finalSec,
    comment,
    content,
    constant: Boolean(constant),
    selective: Boolean(selective),
    insertion_order,
    enabled: Boolean(enabled),
    position: topPos,
    use_regex: hasRegex,
    extensions: {
      position: numPos,
      exclude_recursion,
      prevent_recursion,
      delay_until_recursion,
      display_index: id,
      probability: 100,
      useProbability: true,
      depth,
      selectiveLogic,
      outlet_name: '',
      group,
      group_override,
      group_weight,
      use_group_scoring: false,
      scan_depth: null,
      match_whole_words: null,
      case_sensitive: null,
      automation_id: '',
      role,
      vectorized: false,
      sticky: 0,
      cooldown: 0,
      delay: 0,
      match_persona_description: false,
      match_character_description: false,
      match_character_personality: false,
      match_character_depth_prompt: false,
      match_scenario: false,
      match_creator_notes: false,
      triggers: [],
      ignore_budget: false,
      ...extensions,
    },
  };
}

function makeMarker(label) {
  return makeEntry({
    comment: label,
    content: '',
    keys: [],
    constant: true,
    enabled: false,
    extPosition: 1,
  });
}

function renderCharV2(c) {
  const reqStr = (field, fallback) => {
    const v = c[field];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (fallback !== undefined) return fallback;
    throw new Error(`[角色:${c.name || '未命名'}] 缺少必填字段 "${field}"`);
  };
  const name = reqStr('name');
  const tagName = sanitizeTagName(c.tagName || name);
  const gender = reqStr('gender');
  const impression = reqStr('impression');

  if (!c.psych || typeof c.psych !== 'object') {
    throw new Error(`[角色:${name}] 缺少心理模型对象 psych: { trauma, defense, trigger, need }`);
  }
  const trauma = String(c.psych.trauma || '').trim();
  const defense = String(c.psych.defense || '').trim();
  const trigger = String(c.psych.trigger || '').trim();
  const need = String(c.psych.need || '').trim();
  if (!trauma || !defense || !trigger || !need) {
    throw new Error(`[角色:${name}] 心理模型 4 槽必须齐全 (trauma/defense/trigger/need 均不能为空)`);
  }

  const behaviors = Array.isArray(c.behaviors) ? c.behaviors.map(x => String(x).trim()).filter(Boolean) : [];
  if (behaviors.length < 2) {
    throw new Error(`[角色:${name}] behaviors (行为与表达特征) 至少需要 2 条`);
  }

  const dialogues = Array.isArray(c.dialogues) ? c.dialogues.map(x => String(x).trim()).filter(Boolean) : [];
  if (dialogues.length < 3) {
    throw new Error(`[角色:${name}] dialogues (对话范例) 至少需要 3 句`);
  }

  const keys = Array.isArray(c.keys) && c.keys.length ? c.keys : [name];
  validateKeysSafe(`角色:${name}`, keys, c.secondary_keys || []);

  const quoteDialogue = (line) => {
    const raw = line.replace(/^[“”「」"\s]+|[“”「」"\s]+$/g, '').trim();
    if (raw.length < 6) {
      throw new Error(`[角色:${name}] 对话范例过短 (<6字: "${raw}")，严禁用正文词语/标签凑台词！`);
    }
    return `“${raw}”`;
  };

  if (/^男/.test(gender)) {
    const femaleLeak = [c.chest, c.bottom, c.shoes, c.top].filter(Boolean).join(' ');
    if (/(及膝裙|百褶裙|连衣裙|长筒袜|丝袜|高跟鞋|曲线优美|丰满挺拔|罩杯)/.test(femaleLeak)) {
      throw new Error(`[角色:${name}] 男性角色疑似被批量错套女性外貌/服饰模板: ${femaleLeak.slice(0, 80)}`);
    }
  }

  const lines = [
    `<${tagName}character>`,
    `名字:${name}`,
    `性别:${gender}`,
    `印象:${impression}`,
    '',
    `发色:${reqStr('hairColor', '原典未载')}`,
    `发型:${reqStr('hairStyle', '原典未载')}`,
    `瞳色:${reqStr('eyeColor', '原典未载')}`,
    `身材:${reqStr('body', '原典未载')}`,
    `胸部:${reqStr('chest', '原典未载')}`,
    `上衣:${reqStr('top', '原典未载')}`,
    `下装:${reqStr('bottom', '原典未载')}`,
    `配饰:${reqStr('accessories', '原典未载')}`,
    `鞋子:${reqStr('shoes', '原典未载')}`,
    '',
    `性格特征:${reqStr('personality')}`,
    '行为与表达特征:',
    ...behaviors.map(b => `- ${b.replace(/^-\s*/, '')}`),
    '',
    '心理模型:',
    `- Trauma: ${trauma}`,
    `- Defense: ${defense}`,
    `- Trigger: ${trigger}`,
    `- Need: ${need}`,
    '',
    '对话范例:',
    ...dialogues.map(d => `- ${quoteDialogue(d)}`),
    `</${tagName}character>`,
  ];

  const content = lines.join('\n');
  if (/【待补】|\bTODO\b|\bundefined\b/i.test(content)) {
    throw new Error(`[角色:${name}] 正文严禁出现裸【待补】/TODO/undefined`);
  }

  return makeEntry({
    comment: c.comment || `角色:${name}`,
    content,
    keys,
    secondary_keys: c.secondary_keys || [],
    constant: false,
    enabled: c.enabled !== undefined ? Boolean(c.enabled) : true,
    extPosition: 1,
    selectiveLogic: c.selectiveLogic ?? 0,
    group: c.group || '',
    group_override: Boolean(c.group_override),
    group_weight: c.group_weight ?? 100,
    exclude_recursion: c.exclude_recursion ?? false,
  });
}

function renderSetting(s) {
  const name = String(s.name || '').trim();
  if (!name) throw new Error('[renderSetting] 缺少 name');
  const tagName = sanitizeTagName(s.tagName || name);
  const heading = String(s.heading || name).trim();
  const body = String(s.body || '').trim();
  if (!body) throw new Error(`[设定:${name}] body 不能为空`);
  const keys = Array.isArray(s.keys) && s.keys.length ? s.keys : [name];
  validateKeysSafe(`设定:${name}`, keys, s.secondary_keys || []);

  const hasH2 = /^##\s+\S/m.test(body);
  const content = hasH2
    ? `<设定_${tagName}>\n${body}\n</设定_${tagName}>`
    : `<设定_${tagName}>\n## ${heading}\n${body}\n</设定_${tagName}>`;

  if (/【待补】|\bTODO\b|\bundefined\b/i.test(content)) {
    throw new Error(`[设定:${name}] 正文严禁出现裸【待补】/TODO/undefined`);
  }

  return makeEntry({
    comment: s.comment || `设定:${name}`,
    content,
    keys,
    secondary_keys: s.secondary_keys || [],
    constant: false,
    enabled: s.enabled !== undefined ? Boolean(s.enabled) : true,
    extPosition: 1,
    exclude_recursion: s.exclude_recursion ?? true,
  });
}

function renderLocation(loc) {
  const name = String(loc.name || '').trim();
  if (!name) throw new Error('[renderLocation] 缺少 name');
  const tagName = sanitizeTagName(loc.tagName || name);
  const body = String(loc.body || '').trim();
  if (!body) throw new Error(`[地点:${name}] body 不能为空`);

  const fieldPattern = loc.fieldPattern || '(?:当前)?(?:战地)?(?:位置|坐标|地界|地盘方位|街区|方位)';
  const aliases = Array.isArray(loc.aliases) ? loc.aliases.filter(Boolean) : [];
  let regexStr = loc.customRegex;
  if (!regexStr) {
    const cleanName = name.replace(/[（(][^）)]*[）)]/g, '').trim();
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rawPool = Array.from(new Set([cleanName, ...aliases]));
    const patternParts = loc.rawPatterns && loc.rawPatterns.length
      ? loc.rawPatterns
      : rawPool.map(esc);
    regexStr = `/<status>(?:(?!<\\/status>)[\\s\\S])*?${fieldPattern}\\s*[*]*\\s*[:：][^\\n<]*(${patternParts.join('|')})(?:(?!<\\/status>)[\\s\\S])*?<\\/status>/i`;
  }

  const re = parseSTRegex(regexStr);
  if (!re || re.error) {
    throw new Error(`[地点:${name}] 地点正则编译失败: ${re ? re.error : regexStr}`);
  }
  const testLabel = loc.testLabel || '📍当前位置';
  const testSample = `<status>\n${testLabel}：${name.replace(/[（(][^）)]*[）)]/g, '').trim()}\n</status>`;
  if (!re.test(testSample)) {
    throw new Error(`[地点:${name}] 地点正则未命中自身全名仿真样本 (${testLabel}：${name})`);
  }

  const hasH2 = /^##\s+\S/m.test(body);
  const content = hasH2
    ? `<地点:${tagName}>\n${body}\n</地点:${tagName}>`
    : `<地点:${tagName}>\n## ${name}\n${body}\n</地点:${tagName}>`;

  return makeEntry({
    comment: loc.comment || `地点:${name}`,
    content,
    keys: [regexStr],
    constant: false,
    enabled: loc.enabled !== undefined ? Boolean(loc.enabled) : true,
    extPosition: 1,
    group: loc.isMacro ? '' : (loc.group || ''),
    group_weight: 100,
    group_override: false,
  });
}

function assertNoLocationCollisions(locationEntries, testLabel = '📍当前位置') {
  const micros = locationEntries.filter(e => e.extensions?.group);
  const collisions = [];
  for (const loc of micros) {
    const clean = (loc.comment || '').replace(/^地点[:：]\s*/, '').replace(/[（(][^）)]*[）)]/g, '').trim();
    const fake = `<status>\n${testLabel}：${clean}\n</status>`;
    const hits = micros.filter(other => (other.keys || []).some(k => {
      const re = parseSTRegex(k);
      return re && !re.error && re.test(fake);
    }));
    if (hits.length > 1) {
      collisions.push(`"${clean}" 同时命中 [${hits.map(h => h.comment).join(' + ')}]`);
    }
  }
  if (collisions.length > 0) {
    throw new Error(`[地点互斥撞车检测失败] 共 ${collisions.length} 处撞车:\n  - ${collisions.join('\n  - ')}`);
  }
}

function renderTimeline(tl) {
  const comment = String(tl.comment || '').trim();
  if (!comment) throw new Error('[renderTimeline] 缺少 comment');
  const events = Array.isArray(tl.events) ? tl.events : [];
  const minNodes = tl.minNodes ?? 9;
  if (events.length + 1 < minNodes) {
    throw new Error(`[时间线:${comment}] 节点数不足: ${events.length + 1} < ${minNodes} (建议 12~16 个高密微情境节点)`);
  }
  if (!tl.sandbox || !tl.sandbox.date || !tl.sandbox.summary) {
    throw new Error(`[时间线:${comment}] 必须提供 sandbox: { date: "YYYY年M月D日", summary: "..." }`);
  }

  const lines = ['<world_timeline>'];
  if (tl.header) {
    throw new Error(`[时间线:${comment}] 严禁传 tl.header！<world_timeline> 第一行必须是 -事件A: / -事件A1:，严禁塞任何阶段说明/背景/Time Track/标题杂项！`);
  }

  const dateTuples = [];
  const extractDateNum = (dateStr, ctx) => {
    const m = String(dateStr).match(/(\d{1,6})年(\d{1,2})月(\d{1,2})日/);
    if (!m) {
      throw new Error(`[时间线:${comment}] ${ctx} 日期必须含阿拉伯数字 YYYY年M月D日，当前为: "${dateStr}"`);
    }
    if (m[1] === '1970' && m[2] === '1' && m[3] === '1' && !tl.allow1970) {
      throw new Error(`[时间线:${comment}] 严禁使用 1970年1月1日 敷衍纪年`);
    }
    return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  };

  events.forEach((ev, idx) => {
    const code = ev.code || `A${idx + 1}`;
    if (!/^[A-Z][0-9]*$/.test(code)) {
      throw new Error(`[时间线:${comment}] 事件编号 "${code}" 必须以大写字母开头 (如 A1/A2/B1)`);
    }
    if (idx === 0 && !/^A/.test(code)) {
      throw new Error(`[时间线:${comment}] 单卷首事件编号必须从 A / A1 开始，当前为 "${code}"`);
    }
    const title = String(ev.title || '').trim();
    const date = String(ev.date || '').trim();
    const text = String(ev.text || '').trim();
    if (!title || !date || !text) {
      throw new Error(`[时间线:${comment}] 事件 ${code} 缺少 title/date/text`);
    }
    const dNum = extractDateNum(date, `事件${code}`);
    if (dateTuples.length > 0 && dNum < dateTuples[dateTuples.length - 1].num) {
      throw new Error(
        `[时间线:${comment}] 日期回退: 事件${code} (${date}) 早于上一事件 (${dateTuples[dateTuples.length - 1].raw})`
      );
    }
    dateTuples.push({ num: dNum, raw: date, code });
    lines.push(`-事件${code}: ${title} (${date}): ${text}`);
  });

  const sbDateRaw = String(tl.sandbox.date).replace(/起\s*-\s*∞$/, '').trim();
  const sbNum = extractDateNum(sbDateRaw, '沙盒模式');
  if (dateTuples.length > 0 && sbNum < dateTuples[dateTuples.length - 1].num) {
    throw new Error(
      `[时间线:${comment}] 沙盒模式日期回退: (${sbDateRaw}) 早于上一事件 (${dateTuples[dateTuples.length - 1].raw})`
    );
  }
  lines.push(`-事件X: 沙盒模式 (${sbDateRaw}起 - ∞): ${tl.sandbox.summary.trim()}`);
  lines.push('</world_timeline>');

  return makeEntry({
    comment,
    content: lines.join('\n'),
    keys: [],
    constant: true,
    enabled: Boolean(tl.enabled),
    extPosition: 4,
    depth: tl.depth ?? 0,
    role: 0,
  });
}

function renderCoreRule({ comment, tagTitle, sections = [], replacements = [] }) {
  if (!comment || !tagTitle) throw new Error('[renderCoreRule] 缺少 comment 或 tagTitle');
  if (!Array.isArray(replacements) || replacements.length < 8) {
    throw new Error(`[核心规则:${comment}] 词汇替换表数据行必须 >= 8 行，当前仅 ${replacements.length} 行`);
  }
  const cleanTag = sanitizeTagName(tagTitle);
  const lines = [`<核心规则:${cleanTag}>`];
  for (const sec of sections) {
    lines.push(`## ${String(sec.title).trim()}`);
    lines.push(String(sec.body).trim());
    lines.push('');
  }
  lines.push('## 词汇替换表');
  lines.push('| 不合世界观表达 | 作品内规范表达 | 拦截说明 |');
  lines.push('| :--- | :--- | :--- |');
  const skipHeaderRe = /(?:禁用|禁止|原词|错误|替换|允许|正确|推荐|词汇|不合世界观)/;
  let effectiveRows = 0;
  for (const row of replacements) {
    if (!Array.isArray(row) || row.length < 3) {
      throw new Error(`[核心规则:${comment}] 词汇替换表每行必须为 3 列 [原词, 规范词, 说明]`);
    }
    const lineStr = `| ${row[0]} | ${row[1]} | ${row[2]} |`;
    lines.push(lineStr);
    if (!skipHeaderRe.test(lineStr)) effectiveRows++;
  }
  if (effectiveRows < 8) {
    throw new Error(`[核心规则:${comment}] 咩咩制卡台有效识别替换行仅 ${effectiveRows} (<8)！注意数据行内避免含「禁止/禁用/替换/允许/正确/推荐/词汇」等表头跳过词，请补足有效行`);
  }
  lines.push(`</核心规则:${cleanTag}>`);

  return makeEntry({
    comment,
    content: lines.join('\n'),
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });
}

function renderEasterEggs({ comment = '核心规则:开放性话题池', usageRules, items = [] }) {
  if (!Array.isArray(items) || items.length < 8) {
    throw new Error(`[easter_eggs] 话题池至少需要 8 条 (建议 14~16 条)，当前仅 ${items.length} 条`);
  }
  const defaultRules = [
    '- 每 5~8 回合至多自然抛出 1 个话题，严禁高频连环抛掷。',
    '- 必须在当前场景的地点、人物与正在发生的事务自然匹配时引入，禁止无铺垫突兀转折。',
    '- 抛出后若 {{user}} 未接茬或转移焦点，该话题立即沉底，不得二次推销。',
    '- 话题本身仅作为情境切片与交谈引子，不得更改状态栏数值，亦不触发战斗裁定。',
  ];
  const lines = [
    '<easter_eggs>',
    '## 使用规则',
    ...(Array.isArray(usageRules) && usageRules.length ? usageRules : defaultRules),
    '',
    '## 话题池',
  ];
  for (const it of items) {
    const src = it.source || '原著';
    if (!/^(原著|衍生|自创)/.test(src)) {
      throw new Error(`[easter_eggs] 话题 "${it.title}" source 须以 原著/衍生/自创 开头`);
    }
    lines.push(`- [来源:${src}] ${it.title}: 触发: ${it.trigger} ｜呈现: ${it.present} ｜延伸: ${it.extend}`);
  }
  lines.push('</easter_eggs>');
  return makeEntry({
    comment,
    content: lines.join('\n'),
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });
}

function renderVisualPropsEngine({ comment = '输出规则:视觉道具与分镜特效引擎', body }) {
  const txt = String(body || '').trim();
  if (!txt) throw new Error('[visual_props_engine] body 不能为空');
  if (/\{\{setvar::/.test(txt)) {
    throw new Error('[visual_props_engine] 严禁将视觉道具引擎塞进 {{setvar::...}}，必须直接输出 <visual_props_engine>');
  }
  if (/<核心规则[:：]/.test(txt)) {
    throw new Error('[visual_props_engine] 严禁在外部包裹 <核心规则:...>');
  }
  const content = /^<visual_props_engine>/.test(txt)
    ? txt
    : `<visual_props_engine>\n${txt}\n</visual_props_engine>`;
  return makeEntry({
    comment,
    content,
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });
}

function buildSystemEntries({
  statusFields = [],
  combatDriverBody = null,
  majorMemoryHint = '(记录改变故事的大事件)',
  dailyMemoryHint = '【xx年x月x日】:xxxx (例子，自行替换)',
  userBgHint = '',
}) {
  if (!Array.isArray(statusFields) || statusFields.length < 6 || statusFields.length > 11) {
    throw new Error(`[status_format] 状态栏字段数量必须为 6~11 项，当前为 ${statusFields.length}`);
  }
  for (const f of statusFields) {
    if (!/<!--\s*规则[:：]/.test(f)) {
      throw new Error(`[status_format] 字段缺少 <!-- 规则:... --> 注释: ${f}`);
    }
    const visiblePart = f.replace(/<!--[\s\S]*?-->/g, '');
    if (/(?:^|[^\w])(?:EXP|等级\s*[:：]|经验值\s*[:：]|疲劳值\s*[:：])/.test(visiblePart)) {
      throw new Error(`[status_format] 严禁出现等级/EXP/疲劳值字段: ${f}`);
    }
  }

  const statusContent = [
    '{{setvar::status_format::',
    '<status_format>',
    '不要输出 CSS/HTML 样式。请严格按照以下 XML 格式输出：',
    '<status>',
    ...statusFields,
    '</status>',
    '</status_format>',
    '}}',
  ].join('\n');

  const statusEntry = makeEntry({
    comment: '状态栏-默认',
    content: statusContent,
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });

  let combatEntry = null;
  if (combatDriverBody) {
    const body = String(combatDriverBody).trim();
    const wrapped = /^<combat_driver>/.test(body) ? body : `<combat_driver>\n${body}\n</combat_driver>`;
    combatEntry = makeEntry({
      comment: '战斗思维链',
      content: `{{setvar::combat_driver::\n<!-- 每回合必须输出 <combat_driver> 模块。若本回合无战斗，仅输出"无" -->\n${wrapped}\n}}`,
      keys: [],
      constant: true,
      enabled: true,
      extPosition: 1,
    });
  }

  const clearVars = [];
  if (combatEntry) clearVars.push('{{setvar::combat_driver::}}');
  clearVars.push('{{setvar::status_format::}}');
  clearVars.push('{{setvar::世界书重大记忆存储::}}');
  clearVars.push('{{setvar::世界书日常记忆存储::}}');
  clearVars.push('{{setvar::世界书玩家身世背景::}}');

  const clearEntry = makeEntry({
    comment: '🗑️清空局部变量(别关)',
    content: clearVars.join('\n'),
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 0,
  });

  const dailyMemEntry = makeEntry({
    comment: '日常记忆存储',
    content: `{{setvar::世界书日常记忆存储::\n${dailyMemoryHint}\n}}`,
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });

  const majorMemEntry = makeEntry({
    comment: '重大记忆存储',
    content: `{{setvar::世界书重大记忆存储::\n核心设定：\n${majorMemoryHint}\n}}`,
    keys: [],
    constant: true,
    enabled: true,
    extPosition: 1,
  });

  const userBgEntry = makeEntry({
    comment: '玩家身世背景',
    content: `{{setvar::世界书玩家身世背景::\n{{user}}身世背景：${userBgHint ? '\n' + userBgHint : ''}\n}}`,
    keys: [],
    constant: true,
    enabled: false,
    extPosition: 1,
  });

  return { clearEntry, dailyMemEntry, majorMemEntry, userBgEntry, statusEntry, combatEntry };
}

function convertToSTWorldBook(characterBook) {
  const result = {
    entries: {},
    originalData: {
      name: characterBook.name,
      description: characterBook.description || '',
      scan_depth: characterBook.scan_depth ?? 4,
      token_budget: characterBook.token_budget ?? 2048,
      recursive_scanning: Boolean(characterBook.recursive_scanning),
      extensions: characterBook.extensions || {},
      entries: characterBook.entries,
    },
  };

  characterBook.entries.forEach((entry, index) => {
    const uid = entry.id !== undefined ? entry.id : index;
    const ext = entry.extensions || {};
    result.entries[String(uid)] = {
      uid,
      key: Array.isArray(entry.keys) ? entry.keys : [],
      keysecondary: Array.isArray(entry.secondary_keys) ? entry.secondary_keys : [],
      comment: entry.comment || '',
      content: entry.content || '',
      constant: Boolean(entry.constant),
      vectorized: Boolean(ext.vectorized),
      selective: entry.selective !== undefined ? Boolean(entry.selective) : true,
      selectiveLogic: ext.selectiveLogic ?? 0,
      addMemo: Boolean(entry.comment),
      order: entry.insertion_order ?? (index + 1),
      position: ext.position ?? (entry.position === 'before_char' ? 0 : 1),
      disable: !entry.enabled,
      excludeRecursion: Boolean(ext.exclude_recursion),
      preventRecursion: Boolean(ext.prevent_recursion),
      delayUntilRecursion: Boolean(ext.delay_until_recursion),
      probability: ext.probability ?? 100,
      useProbability: ext.useProbability !== undefined ? Boolean(ext.useProbability) : true,
      depth: ext.depth ?? 4,
      group: ext.group ?? '',
      groupOverride: Boolean(ext.group_override),
      groupWeight: ext.group_weight ?? 100,
      scanDepth: ext.scan_depth ?? null,
      caseSensitive: ext.case_sensitive ?? null,
      matchWholeWords: ext.match_whole_words ?? null,
      useGroupScoring: ext.use_group_scoring ?? false,
      automationId: ext.automation_id ?? '',
      role: ext.role ?? 0,
      sticky: ext.sticky ?? 0,
      cooldown: ext.cooldown ?? 0,
      delay: ext.delay ?? 0,
      displayIndex: ext.display_index ?? index,
      outletName: ext.outlet_name ?? '',
      matchPersonaDescription: Boolean(ext.match_persona_description),
      matchCharacterDescription: Boolean(ext.match_character_description),
      matchCharacterPersonality: Boolean(ext.match_character_personality),
      matchCharacterDepthPrompt: Boolean(ext.match_character_depth_prompt),
      matchScenario: Boolean(ext.match_scenario),
      matchCreatorNotes: Boolean(ext.match_creator_notes),
      triggers: Array.isArray(ext.triggers) ? ext.triggers : [],
      ignoreBudget: Boolean(ext.ignore_budget),
      extensions: ext,
    };
  });

  return result;
}

function readPngDimensionsAndHash(pngBuf) {
  if (pngBuf.length < 24 || pngBuf.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
    throw new Error('封面文件不是合法 PNG（缺少 8 字节 PNG 文件头）');
  }
  const w = pngBuf.readUInt32BE(16);
  const h = pngBuf.readUInt32BE(20);
  const hash = crypto.createHash('md5');
  let off = 8;
  while (off < pngBuf.length) {
    const len = pngBuf.readUInt32BE(off);
    const type = pngBuf.toString('ascii', off + 4, off + 8);
    const cd = pngBuf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR' || type === 'IDAT') {
      hash.update(type);
      hash.update(cd);
    }
    off += 12 + len;
  }
  return { w, h, hash: hash.digest('hex') };
}

function writeDualChunksPng(coverPngBuf, v2CardObj, destPath) {
  const v2Obj = { ...v2CardObj, spec: 'chara_card_v2', spec_version: '2.0' };
  const v3Obj = { ...v2CardObj, spec: 'chara_card_v3', spec_version: '3.0' };
  const v2B64 = Buffer.from(JSON.stringify(v2Obj), 'utf8').toString('base64');
  const v3B64 = Buffer.from(JSON.stringify(v3Obj), 'utf8').toString('base64');

  const signature = coverPngBuf.slice(0, 8);
  let off = 8;
  const chunks = [];
  let inserted = false;

  while (off < coverPngBuf.length) {
    const length = coverPngBuf.readUInt32BE(off);
    const type = coverPngBuf.toString('ascii', off + 4, off + 8);
    const totalLen = 12 + length;
    const chunkBuf = coverPngBuf.slice(off, off + totalLen);

    if (type === 'tEXt') {
      const cd = coverPngBuf.slice(off + 8, off + 8 + length);
      const ni = cd.indexOf(0);
      const kw = cd.toString('ascii', 0, ni).toLowerCase();
      if (kw === 'chara' || kw === 'ccv3') {
        off += totalLen;
        continue;
      }
    }

    if (type === 'IEND' && !inserted) {
      inserted = true;
      const typeBuf = Buffer.from('tEXt', 'ascii');
      for (const [kw, b64] of [['chara', v2B64], ['ccv3', v3B64]]) {
        const dataBuf = Buffer.concat([Buffer.from(kw + '\0', 'binary'), Buffer.from(b64, 'binary')]);
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(dataBuf.length, 0);
        const crcBuf = Buffer.alloc(4);
        crcBuf.writeUInt32BE(zlib.crc32(Buffer.concat([typeBuf, dataBuf])), 0);
        chunks.push(Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]));
      }
      chunks.push(chunkBuf);
    } else {
      chunks.push(chunkBuf);
    }
    off += totalLen;
  }

  atomicWriteSync(destPath, Buffer.concat([signature, ...chunks]));
}

function exportCardAndWorld({
  ipFolderName,
  cardName,
  description,
  worldBookName,
  oldWorldBookNames = [],
  firstMes,
  alternateGreetings = [],
  creatorNotes = '',
  postHistoryInstructions = '',
  entries = [],
  coverPngPath,
  wenfengMdContent = null,
  wenfengFileName = null,
  minCoverPx = 400,
  isDLC = false,
  syncST = true,
  outLatestDir = null,
  outRepoDir = null,
}) {
  if (!cardName || !/^.+ - 沙盒$/.test(cardName)) {
    throw new Error(`[export] cardName 必须符合 "作品名 - 沙盒" 规范，当前为: "${cardName}"`);
  }
  if (!/^.+同人卡-原作.+$/.test(description || '')) {
    throw new Error(`[export] description 必须符合 "{作品名}同人卡-原作{原作+作者名}" 规范，当前为: "${description}"`);
  }
  if (!worldBookName) {
    throw new Error('[export] 必须提供 worldBookName (如 "作品名 - 沙盒 v1.0")');
  }
  if (!isDLC) {
    const allGreetings = [firstMes, ...alternateGreetings];
    for (let i = 0; i < allGreetings.length; i++) {
      const g = String(allGreetings[i] || '');
      if (!/<opening>[\s\S]*<\/opening>/.test(g)) {
        throw new Error(`[export] 开场白 #${i} 缺少 <opening>...</opening> 成对闭合标签`);
      }
    }
  }

  const finalEntries = entries.map((e, idx) => ({
    ...e,
    id: idx,
    insertion_order: e.insertion_order && e.insertion_order !== 100 ? e.insertion_order : (idx + 1),
    extensions: {
      ...(e.extensions || {}),
      display_index: idx,
    },
  }));

  const charEntries = finalEntries.filter(e => /<[^<>/]+character>/i.test(e.content || ''));
  if (charEntries.length >= 4) {
    const persMap = new Map();
    const behMap = new Map();
    for (const ce of charEntries) {
      const pm = (ce.content.match(/^性格特征\s*:\s*([^\n]+)/m) || [])[1]?.trim();
      const bm = (ce.content.match(/^行为与表达特征\s*:\s*\n([^\n]+)/m) || [])[1]?.trim();
      if (pm && pm !== '原典未载') persMap.set(pm, (persMap.get(pm) || 0) + 1);
      if (bm && bm !== '原典未载') behMap.set(bm, (behMap.get(bm) || 0) + 1);
    }
    for (const [k, cnt] of persMap.entries()) {
      if (cnt >= 4) throw new Error(`[export] 检测到 ${cnt} 位角色套用完全相同的性格特征 ("${k.slice(0, 30)}")，严禁批量灌水套壳！`);
    }
    for (const [k, cnt] of behMap.entries()) {
      if (cnt >= 4) throw new Error(`[export] 检测到 ${cnt} 位角色套用完全相同的行为与表达特征 ("${k.slice(0, 30)}")，严禁批量灌水套壳！`);
    }
  }

  const tls = finalEntries.filter(e => (/^时间线/.test(e.comment || '') || /<world_timeline>/.test(e.content || '')) && (e.content || '').trim() !== '');
  const enabledTls = tls.filter(e => e.enabled);
  if (isDLC) {
    if (enabledTls.length > 0) throw new Error(`[export] DLC 时间线必须默认全部关闭，当前启用 ${enabledTls.length} 条`);
  } else if (tls.length > 0 && enabledTls.length !== 1) {
    throw new Error(`[export] 主卡默认启用的时间线必须恰好为 1 条，当前为 ${enabledTls.length} 条`);
  }

  if (!coverPngPath || !fs.existsSync(coverPngPath)) {
    throw new Error(`[export] 找不到封面 PNG: ${coverPngPath}`);
  }
  const coverBuf = fs.readFileSync(coverPngPath);
  const { w, h, hash: coverHash } = readPngDimensionsAndHash(coverBuf);
  if (Math.min(w, h) < minCoverPx) {
    throw new Error(`[export] 封面分辨率过低 (${w}x${h})，短边必须 >= ${minCoverPx}px，请下载高清官方图！`);
  }

  const targetLatestDir = outLatestDir || LATEST_DIR;
  if (fs.existsSync(targetLatestDir) && !outLatestDir) {
    const targetFile = `${cardName}.png`;
    for (const f of fs.readdirSync(targetLatestDir).filter(x => x.endsWith('.png') && x !== targetFile)) {
      const otherHash = readPngDimensionsAndHash(fs.readFileSync(path.join(targetLatestDir, f))).hash;
      if (otherHash === coverHash) {
        throw new Error(`[export] 封面像素与现有卡 "${f}" 完全相同（严禁借用其他卡底图）！`);
      }
    }
  }

  const characterBook = {
    name: worldBookName,
    description: `${cardName} 关联世界书`,
    scan_depth: 4,
    token_budget: 2048,
    recursive_scanning: false,
    extensions: {},
    entries: finalEntries,
  };

  const cardObj = {
    name: cardName,
    description,
    personality: '',
    scenario: '',
    first_mes: firstMes || '',
    mes_example: '',
    tags: [],
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: cardName,
      description,
      personality: '',
      scenario: '',
      first_mes: firstMes || '',
      mes_example: '',
      creator_notes: creatorNotes || `${cardName} | 共 ${finalEntries.length} 条世界书条目 | 绑定世界书：${worldBookName}`,
      system_prompt: '',
      post_history_instructions: postHistoryInstructions,
      alternate_greetings: alternateGreetings,
      tags: [],
      creator: 'MiemieCardFactory',
      character_version: worldBookName,
      extensions: {
        talkativeness: '0.5',
        fav: false,
        world: worldBookName,
        depth_prompt: { prompt: '', depth: 4, role: 'system' },
      },
      character_book: characterBook,
    },
  };

  const stWorldObj = convertToSTWorldBook(characterBook);

  const repoIpDir = outRepoDir || path.join(REPO_DIR, ipFolderName || cardName.replace(/ - 沙盒$/, ''));
  fs.mkdirSync(repoIpDir, { recursive: true });
  const repoPng = path.join(repoIpDir, `${cardName}.png`);
  const repoCardJson = path.join(repoIpDir, `${cardName}.json`);
  const repoWorldJson = path.join(repoIpDir, `${worldBookName}.json`);
  writeDualChunksPng(coverBuf, cardObj, repoPng);
  atomicWriteSync(repoCardJson, JSON.stringify({ ...cardObj, spec: 'chara_card_v3', spec_version: '3.0' }, null, 2), 'utf8');
  atomicWriteSync(repoWorldJson, JSON.stringify(stWorldObj, null, 2), 'utf8');

  if (wenfengMdContent) {
    const wfTxt = String(wenfengMdContent).trim();
    if (!/\{\{addvar::wenfeng::[\s\S]+\*\*\*\}\}/.test(wfTxt)) {
      throw new Error('[export] 外置文风内容必须使用紧凑的 {{addvar::wenfeng:: ... ***}} 格式');
    }
    const wfPath = path.join(repoIpDir, wenfengFileName || `可选文风_${ipFolderName || cardName.replace(/ - 沙盒$/, '')}.md`);
    atomicWriteSync(wfPath, wfTxt + '\n', 'utf8');
  }

  const latestPng = path.join(targetLatestDir, `${cardName}.png`);
  writeDualChunksPng(coverBuf, cardObj, latestPng);

  if (syncST && ST_DATA_DIR && fs.existsSync(ST_DATA_DIR)) {
    const stCharPng = path.join(ST_CHAR_DIR, `${cardName}.png`);
    const stWorldFile = path.join(ST_WORLD_DIR, `${worldBookName}.json`);
    const stThumbPng = path.join(ST_THUMB_DIR, `${cardName}.png`);
    writeDualChunksPng(coverBuf, cardObj, stCharPng);
    atomicWriteSync(stWorldFile, JSON.stringify(stWorldObj, null, 2), 'utf8');
    if (fs.existsSync(stThumbPng)) {
      try { fs.unlinkSync(stThumbPng); } catch {}
    }
    for (const oldName of oldWorldBookNames) {
      if (!oldName || oldName === worldBookName) continue;
      const oldPath = path.join(ST_WORLD_DIR, oldName.endsWith('.json') ? oldName : `${oldName}.json`);
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch {}
      }
    }
  }

  return {
    cardName,
    worldBookName,
    entryCount: finalEntries.length,
    coverDims: `${w}x${h}`,
    latestPng,
    repoPng,
    repoWorldJson,
  };
}

module.exports = {
  LATEST_DIR,
  REPO_DIR,
  ST_DATA_DIR,
  ST_CHAR_DIR,
  ST_WORLD_DIR,
  ST_THUMB_DIR,
  atomicWriteSync,
  isRegexString,
  parseSTRegex,
  sanitizeTagName,
  expandNaturalAliases,
  validateKeysSafe,
  makeEntry,
  makeMarker,
  renderCharV2,
  renderSetting,
  renderLocation,
  assertNoLocationCollisions,
  renderTimeline,
  renderCoreRule,
  renderEasterEggs,
  renderVisualPropsEngine,
  buildSystemEntries,
  convertToSTWorldBook,
  writeDualChunksPng,
  exportCardAndWorld,
};
