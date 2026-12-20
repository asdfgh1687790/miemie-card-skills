// Pure ES module (Node) for SillyTavern PNG (ccv3/chara tEXt) & JSON character card codec,
// Miemie (咩系卡) automatic detection & parsing (status_format, timelines, characters, initvar),
// and safe non-destructive compilation of MVU artifacts back into PNG / JSON card copies.
// Zero external dependencies.

import { createId, generateAllArtifacts, normalizeBlueprint } from './mvu-generator.mjs';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// ---- CRC32 for PNG chunk writing ----
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngTextChunk(keyword, value) {
  const keyBuf = Buffer.from(keyword, 'latin1');
  const valBuf = Buffer.from(value, 'latin1');
  const data = Buffer.concat([keyBuf, Buffer.from([0]), valBuf]);
  const typeBuf = Buffer.from('tEXt', 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function isPngBuffer(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIG);
}

/**
 * Decode a SillyTavern PNG buffer -> { cardJson, payloadKey, hasBoth, rawChunks }
 */
export function decodePngCard(buf) {
  if (!isPngBuffer(buf)) {
    throw new Error('不是合法的 PNG 图片文件');
  }
  const chunks = {};
  let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;
    if (type === 'tEXt') {
      const data = buf.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0) {
        const key = data.subarray(0, nul).toString('latin1');
        const val = data.subarray(nul + 1).toString('latin1');
        chunks[key] = val;
      }
    }
    off = dataEnd + 4;
  }

  const payloadKey = chunks.ccv3 ? 'ccv3' : chunks.chara ? 'chara' : null;
  if (!payloadKey) {
    throw new Error('该 PNG 图片中没有检测到 SillyTavern 角色卡数据（缺少 ccv3 / chara 元数据块）');
  }
  let cardJson;
  try {
    cardJson = JSON.parse(Buffer.from(chunks[payloadKey], 'base64').toString('utf8'));
  } catch (err) {
    throw new Error(`PNG 中的 ${payloadKey} 角色卡数据解码失败：${err.message}`);
  }
  return {
    cardJson,
    payloadKey,
    hasBoth: Boolean(chunks.ccv3 && chunks.chara),
  };
}

/**
 * Re-encode a SillyTavern cardJson into an existing PNG buffer, keeping image pixels & unrelated chunks intact
 * and updating both `ccv3` and `chara` tEXt chunks consistently so V2/V3 loaders never conflict.
 */
export function encodePngCard(sourcePngBuf, cardJson) {
  if (!isPngBuffer(sourcePngBuf)) {
    throw new Error('源 PNG 缓冲无效');
  }

  // Prepare V3 payload and synced V2 fallback payload
  const v3Payload = structuredClone(cardJson);
  const v2Payload = buildV2SyncedCopy(v3Payload);
  const v3B64 = Buffer.from(JSON.stringify(v3Payload), 'utf8').toString('base64');
  const v2B64 = Buffer.from(JSON.stringify(v2Payload), 'utf8').toString('base64');

  const outParts = [PNG_SIG];
  let off = 8;
  let inserted = false;

  while (off + 12 <= sourcePngBuf.length) {
    const len = sourcePngBuf.readUInt32BE(off);
    const type = sourcePngBuf.subarray(off + 4, off + 8).toString('ascii');
    const chunkEnd = off + 12 + len;
    if (chunkEnd > sourcePngBuf.length) break;

    // Strip old chara / ccv3 tEXt chunks to avoid duplicate/stale payloads
    if (type === 'tEXt') {
      const data = sourcePngBuf.subarray(off + 8, off + 8 + len);
      const nul = data.indexOf(0);
      const key = nul > 0 ? data.subarray(0, nul).toString('latin1') : '';
      if (key === 'chara' || key === 'ccv3') {
        off = chunkEnd;
        continue;
      }
    }

    if (type === 'IEND' && !inserted) {
      outParts.push(makePngTextChunk('chara', v2B64));
      if (v3Payload.spec === 'chara_card_v3' || v3Payload.data) {
        outParts.push(makePngTextChunk('ccv3', v3B64));
      }
      inserted = true;
    }

    outParts.push(sourcePngBuf.subarray(off, chunkEnd));
    off = chunkEnd;
  }

  if (!inserted) {
    throw new Error('源 PNG 缺少 IEND 结束块，无法安全封装');
  }
  return Buffer.concat(outParts);
}

function buildV2SyncedCopy(card) {
  const clone = structuredClone(card);
  if (clone.spec === 'chara_card_v3') {
    clone.spec = 'chara_card_v2';
    clone.spec_version = '2.0';
  }
  return clone;
}

/**
 * Decode either PNG Buffer or JSON UTF-8 Buffer/string into a unified structure.
 */
export function decodeCardBuffer(buf, fileName = '') {
  if (isPngBuffer(buf)) {
    const { cardJson, payloadKey, hasBoth } = decodePngCard(buf);
    return {
      format: 'png',
      fileName,
      payloadKey,
      hasBoth,
      cardJson,
      pngBuffer: buf,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf));
  } catch (err) {
    throw new Error(`不是合法的 PNG 或 JSON 角色卡：${err.message}`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON 顶层必须是对象');
  }
  // Support pure worldbook export JSON (like 同人角色卡通用创作母版_2.0.0.json) gracefully as well
  const isPureWorldbook = !parsed.data && !parsed.character_book && parsed.entries && typeof parsed.entries === 'object';
  return {
    format: isPureWorldbook ? 'worldbook_json' : 'json',
    fileName,
    payloadKey: null,
    hasBoth: false,
    cardJson: parsed,
    pngBuffer: null,
  };
}

// =========================================================================
// Card Structure Extraction & Miemie (咩系卡) Deep Analysis
// =========================================================================

function getCardDataNode(cardJson) {
  if (cardJson?.data && typeof cardJson.data === 'object') return cardJson.data;
  return cardJson;
}

function getBookEntries(cardJson) {
  const data = getCardDataNode(cardJson);
  const book = data?.character_book || cardJson?.character_book;
  if (book && book.entries) {
    return Array.isArray(book.entries) ? book.entries : Object.values(book.entries);
  }
  if (cardJson?.entries && typeof cardJson.entries === 'object') {
    return Array.isArray(cardJson.entries) ? cardJson.entries : Object.values(cardJson.entries);
  }
  return [];
}

function isEntryEnabled(e) {
  if (typeof e?.enabled === 'boolean') return e.enabled;
  if (typeof e?.disable === 'boolean') return !e.disable;
  return true;
}

function cleanFieldName(raw) {
  // Strip leading emoji, skin-tone modifiers, variation selectors, ZWJ, bullets, whitespace
  return String(raw || '')
    .replace(/^[\s\-*•·]+/, '')
    .replace(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Emoji_Presentation}\uFE0F\u200D\u20E3\u2600-\u27BF\s]+/gu, '')
    .replace(/^[\s:：]+/, '')
    .replace(/[\s:：]+$/, '')
    .trim();
}

/**
 * Parse Miemie `{{setvar::status_format::...<status>...</status>...}}` entry lines into MVU blocks.
 */
export function parseMiemieStatusFormat(content = '') {
  const src = String(content || '');
  const statusMatch = src.match(/<status>([\s\S]*?)<\/status>/i);
  const body = statusMatch ? statusMatch[1] : src;
  const lines = body.split(/\r?\n/);

  const parsedFields = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('<!--') || /^（.*）$/.test(line) || /^\(.*\)$/.test(line)) continue;

    // Extract inline <!-- 规则:... --> comment
    let rule = '';
    const commentMatch = line.match(/<!--\s*(?:规则\s*[:：]\s*)?([\s\S]*?)-->/);
    if (commentMatch) {
      rule = commentMatch[1].trim();
    }
    const beforeComment = line.replace(/<!--[\s\S]*?-->/g, '').trim();
    // Split at first colon (fullwidth or ASCII)
    const colonIdx = beforeComment.search(/[:：]/);
    if (colonIdx <= 0) continue;

    const rawLabel = beforeComment.slice(0, colonIdx).trim();
    const rawSample = beforeComment.slice(colonIdx + 1).trim();
    const name = cleanFieldName(rawLabel);
    if (!name || name.length > 32) continue;

    parsedFields.push({ name, rawLabel, rawSample, rule });
  }
  return parsedFields;
}

/**
 * Infer smart MVU block definitions from Miemie status_format fields.
 */
function inferBlocksFromMiemieFields(fields, { usePendingMinusOne = true } = {}) {
  const worldChildren = [];
  const heroBasicChildren = [];
  const heroStatChildren = [];
  const extraBlocks = [];

  for (const f of fields) {
    const combined = `${f.name} ${f.rawSample} ${f.rule}`;

    // 1. Check if it's a dynamic list / bag / gear / relationship / quest field
    if (/(物品|背包|道具|行囊|随身|武装|装备|魔晶石|技能|招式|线索|卷宗|任务|人际|关系|同伴|NPC)/i.test(f.name)) {
      const isNpc = /(人际|关系|同伴|NPC)/i.test(f.name);
      const isSkill = /(技能|招式|魔晶石)/i.test(f.name);
      const children = isNpc
        ? [
            { id: createId('enm'), kind: 'enum', name: '在场状态', options: ['在场', '离场'], defaultValue: '在场', rule: '在场/离场变化时replace' },
            { id: createId('num'), kind: 'number', name: '好感度', defaultValue: usePendingMinusOne ? -1 : 20, min: 0, max: 100, integer: true, pendingAllowed: usePendingMinusOne, rule: '单轮±1~5' },
            { id: createId('txt'), kind: 'text', name: '关系', defaultValue: '', rule: '随剧情深化更新' },
          ]
        : isSkill
          ? [
              { id: createId('enm'), kind: 'enum', name: '熟练度', options: ['入门', '熟练', '精通'], defaultValue: '入门', rule: '实战精进时晋升（遵循咩卡无等级/EXP原则）' },
              { id: createId('txt'), kind: 'text', name: '说明', defaultValue: '', rule: '' },
            ]
          : [
              { id: createId('num'), kind: 'number', name: '数量', defaultValue: 1, min: 0, max: 999, integer: true, rule: '消耗归零remove' },
              { id: createId('txt'), kind: 'text', name: '状态说明', defaultValue: '', rule: '' },
            ];
      extraBlocks.push({
        id: createId('rec'),
        kind: 'record',
        name: f.name,
        keyLabel: isNpc ? '人物名' : isSkill ? '技能名' : '物品名',
        rule: f.rule ? `${f.rule}；新增insert 移出remove 禁整表覆盖` : '新增insert 移出remove 禁整表覆盖',
        children,
      });
      continue;
    }

    // 2. Check if it's a percentage / numeric meter (HP/MP/ATB/Limit/负荷/体面度/理智/体力/金币/信用)
    const hasPercentRange = /(\d+)\s*%\s*\/\s*100\s*%|0[-~～]100|0[-~～]99%|HP|MP|ATB|Limit|负荷|气量|魔力|爆发|体面|体力|理智|精神|污染|侵蚀|生命|血量|饱食|水分/i.test(combined);
    const hasMoney = /(金币|金钱|所持金|资金|信用点|Gil|货币|存款|余额|银币|铜币)/i.test(f.name);
    if (hasPercentRange || hasMoney) {
      const defMatch = f.rawSample.match(/(\d+)/);
      const guessedDefault = hasMoney
        ? usePendingMinusOne ? -1 : (defMatch ? Number(defMatch[1]) : 0)
        : defMatch
          ? Math.min(100, Math.max(0, Number(defMatch[1])))
          : usePendingMinusOne ? -1 : 100;
      const numBlock = {
        id: createId('num'),
        kind: 'number',
        name: f.name,
        defaultValue: guessedDefault,
        min: 0,
        max: hasMoney ? 9999999 : 100,
        integer: true,
        pendingAllowed: usePendingMinusOne,
        rule: f.rule || (hasMoney ? '交易/奖赏用delta或replace 禁负数' : '随行动/战斗/休整变化(0~100)'),
      };
      if (hasMoney) heroBasicChildren.push(numBlock);
      else heroStatChildren.push(numBlock);
      continue;
    }

    // 3. Check if it's World / Time / Location / Weather
    if (/(时间|日期|历法|天气|地界|位置|坐标|地点|场景|区域)/i.test(f.name)) {
      const cleanSample = /^[\[【].*[\]】]$/.test(f.rawSample) || f.rawSample.includes('{{') ? '' : f.rawSample;
      worldChildren.push({
        id: createId('txt'),
        kind: 'text',
        name: f.name,
        defaultValue: cleanSample || (usePendingMinusOne ? '' : '待初始化'),
        rule: f.rule || '随剧情推进与移动即时replace',
      });
      continue;
    }

    // 4. Otherwise place in heroBasicChildren (text or enum if clear pipe options exist)
    const cleanSample = /^[\[【].*[\]】]$/.test(f.rawSample) || f.rawSample.includes('{{') ? '' : f.rawSample;
    heroBasicChildren.push({
      id: createId('txt'),
      kind: 'text',
      name: f.name,
      defaultValue: cleanSample || (usePendingMinusOne ? '' : '待初始化'),
      rule: f.rule || '仅在剧情发生实质变化时replace',
    });
  }

  // Ensure World has at least time & location if empty
  if (worldChildren.length === 0) {
    worldChildren.push(
      { id: createId('txt'), kind: 'text', name: '当前时间', defaultValue: usePendingMinusOne ? '' : '待初始化', rule: '随剧情与转场合理推进' },
      { id: createId('txt'), kind: 'text', name: '当前地点', defaultValue: usePendingMinusOne ? '' : '待初始化', rule: '移动时replace' },
    );
  }

  const blocks = [
    { id: createId('grp'), kind: 'group', name: '世界', children: worldChildren },
  ];

  const heroChildren = [];
  if (heroBasicChildren.length > 0) {
    heroChildren.push({ id: createId('grp'), kind: 'group', name: '基本信息', children: heroBasicChildren });
  }
  if (heroStatChildren.length > 0) {
    heroChildren.push({ id: createId('grp'), kind: 'group', name: '状态值', children: heroStatChildren });
  }
  if (heroChildren.length > 0) {
    blocks.push({ id: createId('grp'), kind: 'group', name: '主角', children: heroChildren });
  }
  blocks.push(...extraBlocks);

  // If no NPC record exists yet, add a clean 人物动态表
  if (!extraBlocks.some((b) => /(人物|人际|关系|同伴|NPC)/.test(b.name))) {
    blocks.push({
      id: createId('rec'),
      kind: 'record',
      name: '人物关系',
      keyLabel: '人物名',
      rule: '只记录玩家真正接触过的人物：初次相识insert 好感变化delta/replace 离场改在场状态不随便remove',
      children: [
        { id: createId('enm'), kind: 'enum', name: '在场状态', options: ['在场', '离场'], defaultValue: '在场' },
        { id: createId('num'), kind: 'number', name: '好感度', defaultValue: usePendingMinusOne ? -1 : 20, min: 0, max: 100, integer: true, pendingAllowed: usePendingMinusOne },
        { id: createId('txt'), kind: 'text', name: '关系与印象', defaultValue: '' },
      ],
    });
  }

  return blocks;
}

/**
 * Lightweight YAML object parser for `[initvar]` so already-MVU cards can be imported back into blocks.
 */
export function parseSimpleInitvarYaml(yamlText = '') {
  const lines = String(yamlText || '')
    .split(/\r?\n/)
    .map((raw) => raw.replace(/\t/g, '  '))
    .filter((l) => l.trim() && !l.trim().startsWith('#') && l.trim() !== '---');

  const root = {};
  const stack = [{ indent: -1, obj: root }];

  for (const line of lines) {
    const indent = line.match(/^ */)[0].length;
    const trimmed = line.trim();
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    let key = trimmed.slice(0, colon).trim();
    if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
      key = key.slice(1, -1);
    }
    const rawVal = trimmed.slice(colon + 1).trim();

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].obj;

    if (rawVal === '') {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else if (rawVal === '{}') {
      parent[key] = { __emptyObject: true };
    } else if (rawVal === '[]') {
      parent[key] = [];
    } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      parent[key] = Number(rawVal);
    } else if (rawVal === 'true' || rawVal === 'false') {
      parent[key] = rawVal === 'true';
    } else {
      let s = rawVal;
      if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        s = s.slice(1, -1);
      }
      parent[key] = s;
    }
  }
  // Unwrap accidental stat_data wrapper if present
  return root.stat_data && typeof root.stat_data === 'object' && Object.keys(root).length === 1
    ? root.stat_data
    : root;
}

function objectToBlocks(obj) {
  const blocks = [];
  for (const [rawKey, val] of Object.entries(obj || {})) {
    const access = rawKey.startsWith('_') ? 'readonly' : rawKey.startsWith('$') ? 'hidden' : 'normal';
    const name = rawKey.replace(/^[_$]+/, '') || rawKey;

    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (val.__emptyObject || Object.keys(val).length === 0) {
        blocks.push({
          id: createId('rec'),
          kind: 'record',
          name,
          access,
          keyLabel: '条目名',
          rule: '新增insert 移出remove 禁整表覆盖',
          children: [{ id: createId('txt'), kind: 'text', name: '说明', defaultValue: '' }],
        });
      } else {
        blocks.push({
          id: createId('grp'),
          kind: 'group',
          name,
          access,
          children: objectToBlocks(val),
        });
      }
    } else if (typeof val === 'number') {
      const isPending = val === -1;
      blocks.push({
        id: createId('num'),
        kind: 'number',
        name,
        access,
        defaultValue: val,
        min: 0,
        max: val > 100 ? 9999999 : 100,
        integer: Number.isInteger(val),
        pendingAllowed: isPending,
      });
    } else if (typeof val === 'boolean') {
      blocks.push({
        id: createId('bol'),
        kind: 'boolean',
        name,
        access,
        defaultValue: val,
      });
    } else {
      blocks.push({
        id: createId('txt'),
        kind: 'text',
        name,
        access,
        defaultValue: String(val ?? ''),
      });
    }
  }
  return blocks;
}

/**
 * Analyze a decoded card and produce:
 * - cardSummary (card type, Miemie detection signals, existing MVU/status/timelines/characters/regex/scripts)
 * - suggestedBlueprint (ready to load into the block studio)
 */
export function analyzeImportedCard(decoded, sourcePath = '') {
  const { cardJson, format, fileName } = decoded;
  const data = getCardDataNode(cardJson);
  const entries = getBookEntries(cardJson);
  const ext = data?.extensions || {};
  const scripts = Array.isArray(ext?.tavern_helper?.scripts) ? ext.tavern_helper.scripts : [];
  const regexScripts = Array.isArray(ext?.regex_scripts) ? ext.regex_scripts : [];

  const cardName =
    String(data?.name || cardJson?.name || fileName.replace(/\.(png|json)$/i, '') || '导入的角色卡').trim();
  const worldbookName = String(ext?.world || data?.character_book?.name || cardName).trim();

  // Detect Miemie signatures
  const clearVarEntry = entries.find((e) =>
    /清空局部变量/.test(e.comment || '') || /\{\{setvar::status_format::\}\}/.test(e.content || ''),
  );
  const statusFormatEntry = entries.find((e) =>
    /\{\{setvar::status_format::/i.test(e.content || '') && /<status>/i.test(e.content || ''),
  );
  const combatDriverEntry = entries.find((e) => /\{\{setvar::combat_driver::/i.test(e.content || ''));
  const topicPoolEntry = entries.find((e) => /<easter_eggs>/i.test(e.content || ''));
  const timelineEntries = entries.filter(
    (e) => /<world_timeline>/i.test(e.content || '') || /^时间线[-：:]/i.test(e.comment || ''),
  );
  const characterEntries = entries.filter((e) => /character>/i.test(e.content || ''));
  const hasOpeningTag =
    /<opening>|\[(?:[A-Z_]+_)?OPENING_FLOW\]/i.test(String(data?.first_mes || '')) ||
    (Array.isArray(data?.alternate_greetings) &&
      data.alternate_greetings.some((g) => /<opening>|\[(?:[A-Z_]+_)?OPENING_FLOW\]/i.test(String(g || ''))));

  // Detect existing MVU
  const initvarEntry = entries.find((e) => /\[initvar\]/i.test(e.comment || ''));
  const existingMvuEntries = entries.filter((e) =>
    /\[mvu_update\]|\[initvar\]/i.test(e.comment || '') ||
    /\{\{format_message_variable::stat_data\}\}/.test(e.content || ''),
  );
  const hasExistingMvu =
    existingMvuEntries.length > 0 ||
    scripts.some((s) => /MagVarUpdate|registerMvuSchema/i.test(s.content || ''));

  const miemieSignals = [];
  if (clearVarEntry) miemieSignals.push('清空局部变量条目');
  if (statusFormatEntry) miemieSignals.push('status_format XML 状态栏');
  if (combatDriverEntry) miemieSignals.push('combat_driver 战斗思维链');
  if (timelineEntries.length > 0) miemieSignals.push(`${timelineEntries.length} 条 <world_timeline> 时间线`);
  if (characterEntries.length > 0) miemieSignals.push(`${characterEntries.length} 条 <character> 人物卡`);
  if (topicPoolEntry) miemieSignals.push('<easter_eggs> 开放性话题池');
  if (hasOpeningTag) miemieSignals.push('<opening> 咩卡开场标记');

  const isMiemieCard = miemieSignals.length >= 2 || Boolean(statusFormatEntry || clearVarEntry);

  // Max insertion_order in existing book (for safe @D 0 ordering)
  let maxOrder = 100;
  for (const e of entries) {
    const o = Number(e?.insertion_order ?? e?.order ?? 0);
    if (Number.isFinite(o) && o > maxOrder) maxOrder = o;
  }

  // Build blocks:
  // Priority 1: if card already has [initvar], parse it back into blocks
  // Priority 2: if card has Miemie status_format, parse its emoji fields & <!-- 规则:... --> comments!
  // Priority 3: sensible starter blocks with card name
  let blocks = [];
  let blockOrigin = 'default';
  let parsedStatusFields = [];

  if (initvarEntry && String(initvarEntry.content || '').trim()) {
    const parsedObj = parseSimpleInitvarYaml(initvarEntry.content);
    blocks = objectToBlocks(parsedObj);
    if (blocks.length > 0) blockOrigin = 'existing_initvar';
  }

  if (blocks.length === 0 && statusFormatEntry) {
    parsedStatusFields = parseMiemieStatusFormat(statusFormatEntry.content);
    if (parsedStatusFields.length > 0) {
      blocks = inferBlocksFromMiemieFields(parsedStatusFields, { usePendingMinusOne: true });
      blockOrigin = 'miemie_status_format';
    }
  }

  if (blocks.length === 0) {
    blocks = inferBlocksFromMiemieFields(
      [
        { name: '当前时间', rawSample: '', rule: '随剧情与转场合理推进' },
        { name: '当前地点', rawSample: '', rule: '随主角移动即时replace' },
        { name: '身份与称谓', rawSample: '', rule: '首轮依据玩家设定定值，非重大转折不变' },
        { name: '体力状态', rawSample: '100% / 100%', rule: '战斗/消耗下降，休整恢复' },
        { name: '随身物品', rawSample: '', rule: '获得insert 消耗归零remove' },
      ],
      { usePendingMinusOne: isMiemieCard },
    );
    blockOrigin = 'inferred_default';
  }

  // Pre-build sample EJS rules if Miemie card has multiple timelines
  const activeTimeline = timelineEntries.find((t) => isEntryEnabled(t));
  const ejsRules = [];
  if (isMiemieCard && timelineEntries.length > 1) {
    // Ensure a 世界.当前篇章 field exists or prepare suggested rules
    const firstWorld = blocks.find((b) => b.kind === 'group' && b.name === '世界');
    const timelineLabels = timelineEntries.slice(0, 12).map((t) =>
      String(t.comment || '').replace(/^时间线[-：:]/, '').replace(/\(多选一\)$/, '').trim(),
    );
    if (firstWorld && !firstWorld.children.some((c) => c.name === '当前篇章')) {
      const defLabel = activeTimeline
        ? String(activeTimeline.comment || '').replace(/^时间线[-：:]/, '').replace(/\(多选一\)$/, '').trim()
        : timelineLabels[0] || '序章';
      firstWorld.children.push({
        id: createId('txt'),
        kind: 'text',
        name: '当前篇章',
        defaultValue: defLabel,
        rule: '仅在当前主线卷/篇章彻底收束进入下一卷时replace',
      });
    }
    for (const tl of timelineEntries.slice(0, 3)) {
      const shortName = String(tl.comment || '').replace(/^时间线[-：:]/, '').replace(/\(多选一\)$/, '').trim();
      ejsRules.push({
        id: createId('ejs'),
        path: '世界.当前篇章',
        operator: '===',
        value: shortName,
        entryName: tl.comment,
        note: '自动切换对应篇章时间线',
      });
    }
  }

  const suggestedBlueprint = normalizeBlueprint({
    meta: {
      projectName: cardName,
      worldbookName,
      cdn: 'testingcf',
      updateMode: 'extra_model',
      analysisLang: 'zh',
      analysisMaxWords: 280,
      placeholderMaxDepth: 2,
      // Miemie adaptation switches!
      miemieMode: isMiemieCard,
      useFirstTurnInit: isMiemieCard,
      statusMountMode: isMiemieCard ? 'script_floor' : 'regex_iframe',
      disableMiemieXmlStatus: Boolean(statusFormatEntry),
      baseOrderOffset: Math.max(900, maxOrder + 20),
      targetCardPath: sourcePath || '',
      notes: isMiemieCard
        ? `从咩系卡「${cardName}」自动解析导入：保留清空局部变量/战斗思维链/时间线/角色条，自动关闭旧 XML 状态栏防止串台，采用脚本直挂楼底跳过 0 楼与 <opening> 开场。`
        : `从现有角色卡「${cardName}」导入改造。`,
    },
    blocks,
    ejsRules,
  });

  const summary = {
    cardName,
    worldbookName,
    format,
    spec: cardJson?.spec || (format === 'worldbook_json' ? 'worldbook' : 'v2'),
    fileName,
    sourcePath,
    entryCount: entries.length,
    characterCount: characterEntries.length,
    timelineCount: timelineEntries.length,
    timelines: timelineEntries.map((t) => ({ comment: t.comment, enabled: isEntryEnabled(t) })),
    isMiemieCard,
    miemieSignals,
    hasExistingMvu,
    existingMvuEntries: existingMvuEntries.map((e) => e.comment),
    existingScriptNames: scripts.map((s) => s.name),
    existingRegexNames: regexScripts.map((r) => r.scriptName),
    statusFormatComment: statusFormatEntry?.comment || null,
    parsedStatusFieldCount: parsedStatusFields.length,
    parsedStatusFieldNames: parsedStatusFields.map((f) => f.name),
    blockOrigin,
    maxOrder,
    allEntryNames: entries.map((e) => e.comment).filter(Boolean),
  };

  return { summary, suggestedBlueprint };
}

// =========================================================================
// Compile MVU Blueprint back into Character Card (PNG + JSON Copy, Non-destructive)
// =========================================================================

function nextEntryId(entries) {
  let maxId = 0;
  for (const e of entries) {
    const n = Number(e?.id);
    if (Number.isFinite(n) && n > maxId) maxId = n;
  }
  return maxId + 1;
}

function makeCharBookEntry(id, { comment, content, enabled, constant, position, depth, role, order }) {
  const posNum = position === 'before_char' ? 0 : position === 'after_char' ? 1 : 4;
  return {
    id,
    keys: [],
    secondary_keys: [],
    comment,
    content,
    constant: constant !== false,
    selective: true,
    insertion_order: order,
    enabled: Boolean(enabled),
    position: position === 'at_depth' ? 'at_depth' : position,
    use_regex: false,
    group: '',
    extensions: {
      selectiveLogic: 0,
      position: posNum,
      depth: Number.isFinite(depth) ? depth : 0,
      role: Number.isFinite(role) ? role : 0,
      match_whole_words: true,
      probability: 100,
      useProbability: true,
      sticky: 0,
      cooldown: 0,
      delay: 0,
      exclude_recursion: true,
      prevent_recursion: true,
      delay_until_recursion: false,
      group: '',
      group_override: false,
      group_weight: 100,
      use_group_scoring: false,
      scan_depth: null,
      case_sensitive: false,
      automation_id: '',
      vectorized: false,
      display_index: id,
      outlet_name: '',
      match_persona_description: false,
      match_character_description: false,
      match_character_personality: false,
      match_character_depth_prompt: false,
      match_scenario: false,
      match_creator_notes: false,
      triggers: [],
      ignore_budget: false,
    },
  };
}

function makeTavernScript({ id, name, content, info }) {
  return {
    type: 'script',
    enabled: true,
    name,
    id,
    content,
    info: info || '',
    button: { enabled: false, buttons: [] },
    data: {},
    export_with: { data: true, button: false },
  };
}

/**
 * Merge generated MVU artifacts into a cloned copy of the imported cardJson.
 * Preserves all unrelated fields, extensions, characters, timelines, combat_driver, clear-vars, etc.
 */
export function compileMvuIntoCard(decodedCard, blueprint) {
  const bp = normalizeBlueprint(blueprint);
  const artifacts = generateAllArtifacts(bp);

  if (decodedCard.format === 'worldbook_json') {
    throw new Error('当前导入的是纯世界书 JSON（非角色卡），请导出完整组件包或导入 PNG/JSON 角色卡来编译成品卡');
  }

  const outCard = structuredClone(decodedCard.cardJson);
  const data = getCardDataNode(outCard);
  if (!data.extensions || typeof data.extensions !== 'object') {
    data.extensions = {};
  }

  // 1. Character Book entries
  if (!data.character_book || typeof data.character_book !== 'object') {
    data.character_book = { name: bp.meta.worldbookName || bp.meta.projectName, entries: [] };
  }
  const origEntries = Array.isArray(data.character_book.entries)
    ? data.character_book.entries
    : Object.values(data.character_book.entries || {});

  const report = {
    disabledXmlStatusEntries: [],
    replacedMvuEntries: [],
    addedMvuEntries: [],
    installedScripts: [],
    installedRegexes: [],
  };

  // Disable old Miemie XML status_format entry if requested (prevents dual XML + MVU leak!)
  const managedMvuComments = new Set([
    '[initvar]变量初始化勿开',
    '变量列表',
    '[mvu_update]变量更新规则',
    '[mvu_update]变量输出格式',
    '[mvu_update]变量输出格式强调',
  ]);

  const keptEntries = [];
  let maxOrder = 100;
  for (const e of origEntries) {
    const cmt = String(e?.comment || '');
    if (managedMvuComments.has(cmt)) {
      report.replacedMvuEntries.push(cmt);
      continue;
    }
    if (
      bp.meta.disableMiemieXmlStatus &&
      /\{\{setvar::status_format::/i.test(e?.content || '') &&
      /<status>/i.test(e?.content || '')
    ) {
      e.enabled = false;
      report.disabledXmlStatusEntries.push(cmt || '状态栏-默认');
    }
    const o = Number(e?.insertion_order ?? e?.order ?? 0);
    if (Number.isFinite(o) && o > maxOrder) maxOrder = o;
    keptEntries.push(e);
  }

  // Compute safe insertion_order: 更新规则 > 输出格式 > 变量列表 (and all > existing maxOrder)
  const baseOrder = Math.max(bp.meta.baseOrderOffset || 900, maxOrder + 20);
  let uid = nextEntryId(keptEntries);

  const wbPlan = [
    {
      comment: '[initvar]变量初始化勿开',
      content: artifacts.initvarYaml,
      enabled: false,
      constant: true,
      position: 'after_char',
      depth: 4,
      role: 0,
      order: baseOrder - 1,
    },
    {
      comment: '变量列表',
      content: artifacts.variableListEntry,
      enabled: true,
      constant: true,
      position: 'at_depth',
      depth: 0,
      role: 0,
      order: baseOrder,
    },
    {
      comment: '[mvu_update]变量输出格式',
      content: artifacts.outputFormatEntry,
      enabled: true,
      constant: true,
      position: 'at_depth',
      depth: 0,
      role: 0,
      order: baseOrder + 1,
    },
    {
      comment: '[mvu_update]变量更新规则',
      content: artifacts.updateRulesEntry,
      enabled: true,
      constant: true,
      position: 'at_depth',
      depth: 0,
      role: 0,
      order: baseOrder + 2,
    },
    {
      comment: '[mvu_update]变量输出格式强调',
      content: artifacts.formatEmphasisEntry,
      enabled: bp.meta.updateMode === 'inline_ai',
      constant: true,
      position: 'at_depth',
      depth: 0,
      role: 0,
      order: baseOrder + 3,
    },
  ];

  for (const spec of wbPlan) {
    keptEntries.push(makeCharBookEntry(uid++, spec));
    report.addedMvuEntries.push(`${spec.comment} (enabled=${spec.enabled}, order=${spec.order})`);
  }
  data.character_book.entries = keptEntries;

  // 2. TavernHelper character scripts
  if (!data.extensions.tavern_helper || typeof data.extensions.tavern_helper !== 'object') {
    data.extensions.tavern_helper = { scripts: [], variables: {} };
  }
  const origScripts = Array.isArray(data.extensions.tavern_helper.scripts)
    ? data.extensions.tavern_helper.scripts
    : [];
  const managedScriptIds = new Set(['mvu-core', 'mvu-zod-schema', 'mvu-floor-status', 'mvu-auto-worldbook']);
  const managedScriptNames = new Set(['MVU', 'MVU ZOD', '变量状态栏', 'MVU自动世界书(进阶EJS)']);

  const keptScripts = origScripts.filter(
    (s) => !managedScriptIds.has(s?.id) && !managedScriptNames.has(s?.name),
  );

  const newScripts = [
    makeTavernScript({
      id: 'mvu-core',
      name: 'MVU',
      content: artifacts.mvuLoaderJs,
      info: 'MagVarUpdate 变量框架底座（由 MVU 积木开发工坊注入）',
    }),
    makeTavernScript({
      id: 'mvu-zod-schema',
      name: 'MVU ZOD',
      content: artifacts.zodSchemaJs,
      info: '抗降智加固版 Zod Schema 变量校验网关',
    }),
  ];

  if (bp.meta.statusMountMode === 'script_floor') {
    newScripts.push(
      makeTavernScript({
        id: 'mvu-floor-status',
        name: '变量状态栏',
        content: artifacts.floorStatusScriptJs,
        info: '咩卡适配·脚本直挂楼底状态栏（自动跳过 0 楼与 <opening> 开场）',
      }),
    );
  }

  if (bp.ejsRules.some((r) => r.path && r.entryName)) {
    newScripts.push(
      makeTavernScript({
        id: 'mvu-auto-worldbook',
        name: 'MVU自动世界书(进阶EJS)',
        content: artifacts.advancedEjsJs,
        info: '根据 MVU 变量自动切换世界书条目开关（含防重入锁）',
      }),
    );
  }

  data.extensions.tavern_helper.scripts = [...keptScripts, ...newScripts];
  report.installedScripts = newScripts.map((s) => s.name);

  // 3. Card-scoped regex_scripts
  const origRegex = Array.isArray(data.extensions.regex_scripts) ? data.extensions.regex_scripts : [];
  const managedRegexIds = new Set([
    'mvu-remove-update',
    'mvu-remove-placeholder',
    'mvu-beautify-updating',
    'mvu-beautify-complete',
    'mvu-status-bar',
    'mvu-hide-update-block',
    'mvu-hide-placeholder',
  ]);
  const keptRegex = origRegex.filter((r) => !managedRegexIds.has(r?.id));
  const cleanNewRegex = artifacts.regexScripts.map(({ _guideNote, ...rest }) => rest);
  data.extensions.regex_scripts = [...keptRegex, ...cleanNewRegex];
  report.installedRegexes = cleanNewRegex.map((r) => r.scriptName);

  // Keep world link populated
  if (!data.extensions.world) {
    data.extensions.world = data.character_book.name || bp.meta.worldbookName;
  }

  // 4. Encode PNG if source was PNG
  let outPngBuffer = null;
  if (decodedCard.format === 'png' && decodedCard.pngBuffer) {
    outPngBuffer = encodePngCard(decodedCard.pngBuffer, outCard);
  }

  return {
    cardJson: outCard,
    pngBuffer: outPngBuffer,
    report,
    artifacts,
  };
}
