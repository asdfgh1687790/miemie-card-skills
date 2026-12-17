#!/usr/bin/env node
'use strict';

/**
 * 全维度角色卡硬核体检脚本 v3（零外部依赖可移植版，tools/audit_latest_cards.js）
 *
 * 覆盖：
 *  1. PNG CRC32 校验 + 内置 V2 (chara) / V3 (ccv3) 双块独立 Schema 校验 + data.extensions.world 一致性；
 *  2. 内置咩咩制卡台 CHECK 核心规则引擎（16 字段半角冒号、心理 4 槽、地点/设定标签与 ## 标题、时间线 A-Z 编号与日期单向、话题池 [来源:原著/衍生/自创] + 触发/呈现/延伸、状态栏 <status_format> 与规则注释、核心规则有效替换行 >= 8）；
 *  3. 预设与记忆闭环（pos=0 清空局部变量、禁清 wenfeng、combat_driver 闭环、记忆用 setvar、纯 setvar 禁 pos=4、视觉引擎直出）；
 *  4. 角色防套壳假人（禁 >=5 人复制同一性格/行为、禁男穿女裙、禁 <6 字伪台词、禁裸单字 key、禁 [^\p{L}] 死锁、性别分区纯净）；
 *  5. 时间线严禁 <world_timeline> 内杂项头/尾注、节点 >= 9、沙盒尾；地点必须带 <status> 外壳、全名仿真与同组 0 撞车；
 *  6. 若配置了 MIEMIE_ST_DATA_DIR，同步校验 ST/characters 字节一致、缩略图已清、ST/worlds 顶层 entries 对象 + originalData.entries 数组。
 *
 * 用法：
 *   node tools/audit_latest_cards.js "<目录或单个.png或文件名关键字>"
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const defaultLatestDir = process.env.MIEMIE_LATEST_DIR || path.resolve(process.cwd(), '最新卡_一键修理');
const stDataDir = process.env.MIEMIE_ST_DATA_DIR || '';
const stCharDir = stDataDir ? path.join(stDataDir, 'characters') : '';
const stWorldDir = stDataDir ? path.join(stDataDir, 'worlds') : '';
const stThumbDir = stDataDir ? path.join(stDataDir, 'thumbnails', 'avatar') : '';

const arg = process.argv[2];
let dir = defaultLatestDir;
let nameFilter = null;
if (arg) {
  if (fs.existsSync(arg) && fs.statSync(arg).isDirectory()) {
    dir = arg;
  } else if (fs.existsSync(arg) && fs.statSync(arg).isFile()) {
    dir = path.dirname(arg);
    nameFilter = path.basename(arg);
  } else {
    nameFilter = arg;
  }
}

if (!fs.existsSync(dir)) {
  console.error(`[ERROR] 目标目录不存在: ${dir}`);
  process.exit(1);
}

// 内置与 SillyTavern TavernCardValidator 等价的 V2 / V3 双块校验器（零外部依赖）
function validateV2Card(card) {
  if (!card || card.spec !== 'chara_card_v2') return 'spec';
  if (card.spec_version !== '2.0') return 'spec_version';
  const d = card.data;
  if (!d || typeof d !== 'object') return 'No tavern card data found';
  const req = ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes', 'system_prompt', 'post_history_instructions', 'alternate_greetings', 'tags', 'creator', 'character_version', 'extensions'];
  for (const k of req) {
    if (!Object.prototype.hasOwnProperty.call(d, k)) return `data.${k}`;
  }
  if (!Array.isArray(d.alternate_greetings) || !Array.isArray(d.tags) || typeof d.extensions !== 'object' || d.extensions === null) {
    return 'data.types';
  }
  if (d.character_book) {
    const b = d.character_book;
    if (!Object.prototype.hasOwnProperty.call(b, 'extensions') || typeof b.extensions !== 'object' || b.extensions === null) return 'data.character_book.extensions';
    if (!Array.isArray(b.entries)) return 'data.character_book.entries';
  }
  return null;
}

function validateV3Card(card) {
  if (!card || card.spec !== 'chara_card_v3') return 'spec';
  const ver = Number(card.spec_version);
  if (Number.isNaN(ver) || ver < 3.0 || ver >= 4.0) return 'spec_version';
  if (!card.data || typeof card.data !== 'object') return 'No tavern card data found';
  return null;
}

function readCardPng(p) {
  const buf = fs.readFileSync(p);
  const hash = crypto.createHash('md5');
  let off = 8;
  const chunks = {};
  let w = 0, h = 0, crcBad = 0;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const cd = buf.slice(off + 8, off + 8 + len);
    const storedCrc = buf.readUInt32BE(off + 8 + len);
    const calcCrc = zlib.crc32(buf.slice(off + 4, off + 8 + len)) >>> 0;
    if (storedCrc !== calcCrc) crcBad++;

    if (type === 'IHDR') {
      w = cd.readUInt32BE(0);
      h = cd.readUInt32BE(4);
      hash.update(type);
      hash.update(cd);
    } else if (type === 'IDAT') {
      hash.update(type);
      hash.update(cd);
    } else if (type === 'tEXt') {
      const ni = cd.indexOf(0);
      const kw = cd.toString('ascii', 0, ni);
      if (kw === 'chara' || kw === 'ccv3') {
        chunks[kw] = JSON.parse(Buffer.from(cd.slice(ni + 1).toString('utf8'), 'base64').toString('utf8'));
      }
    }
    off += 12 + len;
  }
  return { hash: hash.digest('hex'), w, h, crcBad, chunks, card: chunks.ccv3 || chunks.chara };
}

function parseSTRegex(str) {
  if (typeof str !== 'string') return null;
  const m = str.match(/^\/(.+)\/([gimsuy]*)$/);
  if (!m) return null;
  try {
    return new RegExp(m[1], m[2]);
  } catch (e) {
    return { error: e.message };
  }
}

function checkPairedTag(text, re) {
  const stack = [];
  let opens = 0;
  for (const m of text.matchAll(re)) {
    const closing = Boolean(m[1]);
    const name = m[2];
    if (!closing) { opens++; stack.push(name); }
    else if (stack.pop() !== name) return false;
  }
  return opens > 0 && stack.length === 0;
}

function effectiveReplacementCount(text) {
  let n = 0, inTable = false;
  for (const line of text.split(/\r?\n/)) {
    if (/词汇.*(?:替换|对照)|替换.*(?:表|词汇)/.test(line)) { inTable = true; continue; }
    if (/(?:→|⇒|=>|->|替换为|改称为|应称为)/.test(line) && !/^\s*(?:规则|说明|例如)/.test(line)) { n++; continue; }
    if (
      inTable &&
      /^\s*\|/.test(line) &&
      line.split('|').filter(x => x.trim()).length >= 2 &&
      !/^[\s|:\-]+$/.test(line) &&
      !/(?:禁用|禁止|原词|错误|替换|允许|正确|推荐|词汇|不合世界观)/.test(line)
    ) {
      n++;
    }
  }
  return n;
}

const allFiles = fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort();
const files = nameFilter ? allFiles.filter(f => f.includes(nameFilter)) : allFiles;
const stWorlds = new Set(stWorldDir && fs.existsSync(stWorldDir) ? fs.readdirSync(stWorldDir).map(x => x.replace(/\.json$/i, '')) : []);

const coverMap = new Map();
for (const f of allFiles) {
  try {
    const { hash } = readCardPng(path.join(dir, f));
    if (!coverMap.has(hash)) coverMap.set(hash, []);
    coverMap.get(hash).push(f);
  } catch {}
}

console.log(`=== 开始全维度深度体检 v3（共 ${files.length} / ${allFiles.length} 张） ===\n`);

const REQUIRED_CHAR_16 = ['名字:', '性别:', '印象:', '发色:', '发型:', '瞳色:', '身材:', '胸部:', '上衣:', '下装:', '配饰:', '鞋子:', '性格特征:', '行为与表达特征:', '心理模型:', '对话范例:'];
const summary = [];

for (const f of files) {
  const full = path.join(dir, f);
  const { hash, w, h, crcBad, chunks, card } = readCardPng(full);
  const d = card.data || card;
  const book = d.character_book || {};
  const entries = Array.isArray(book.entries) ? book.entries : Object.values(book.entries || {});
  const isDLC = /DLC/i.test(f);

  const issues = [];
  const warns = [];

  if (crcBad > 0) issues.push(`PNG块CRC32损坏(${crcBad}处)`);
  if (!chunks.chara || !chunks.ccv3) issues.push('缺chara或ccv3块');
  if (chunks.chara) {
    const err = validateV2Card(chunks.chara);
    if (err) issues.push(`chara V2校验失败:${err}`);
  }
  if (chunks.ccv3) {
    const err = validateV3Card(chunks.ccv3);
    if (err) issues.push(`ccv3 V3校验失败:${err}`);
  }
  if (chunks.chara && chunks.ccv3) {
    const c2 = chunks.chara.data?.character_book?.entries?.length || 0;
    const c3 = chunks.ccv3.data?.character_book?.entries?.length || 0;
    if (c2 !== c3) issues.push(`chara(${c2})与ccv3(${c3})条目数不一致`);
  }
  if (!Array.isArray(book.entries)) issues.push('entries非数组');
  if (!Object.prototype.hasOwnProperty.call(book, 'extensions') || typeof book.extensions !== 'object') issues.push('缺character_book.extensions');
  if (!d.extensions || typeof d.extensions !== 'object') issues.push('缺data.extensions');
  else if (book.name && d.extensions.world !== book.name) issues.push(`extensions.world(${d.extensions.world})!=book.name(${book.name})`);

  const oldKeys = entries.filter(e =>
    'uid' in e || 'keysecondary' in e || 'disable' in e || 'key' in e || 'order' in e || typeof e.position === 'number'
  ).length;
  if (oldKeys > 0) issues.push(`残留旧键名:${oldKeys}条`);

  const idSet = new Set();
  let dupIds = 0;
  for (const e of entries) {
    if (idSet.has(e.id)) dupIds++;
    idSet.add(e.id);
  }
  if (dupIds > 0) issues.push(`重复id:${dupIds}条`);

  const expectedName = f.replace(/\.png$/i, '');
  if (d.name !== expectedName || card.name !== expectedName) issues.push(`卡名不齐:${d.name}`);
  if (w > 0 && h > 0 && Math.min(w, h) < 350) warns.push(`封面分辨率偏小(${w}x${h})`);
  if (!/^.+同人卡-原作.+$/.test(d.description || '')) issues.push(`简介不合规:${(d.description || '').slice(0, 30)}`);
  if ((card.tags || []).length > 0 || (d.tags || []).length > 0) issues.push('含残留标签');

  // 预设变量与记忆闭环
  const clearEntries = entries.filter(e => /清空局部变量/.test(e.comment || ''));
  if (isDLC && clearEntries.length > 0) issues.push(`DLC含清空局部变量条目(${clearEntries.length}条)`);
  const hasWenfengAssign = entries.some(e => e.enabled && /\{\{(?:setvar|addvar)::wenfeng::[^}]+/.test(e.content || ''));
  const hasCombatAssign = entries.some(e => e.enabled && /\{\{setvar::combat_driver::[^}]+/.test(e.content || ''));
  for (const ce of clearEntries) {
    if (/\{\{setvar::wenfeng::\}\}/.test(ce.content || '') && !hasWenfengAssign) issues.push('id=1误清空预设wenfeng');
    if (/\{\{setvar::combat_driver::\}\}/.test(ce.content || '') && !hasCombatAssign) issues.push('id=1误清空预设combat_driver');
    if (hasCombatAssign && !/\{\{setvar::combat_driver::\}\}/.test(ce.content || '')) issues.push('有combat_driver但id=1未清空combat_driver');
    const cPos = ce.extensions?.position ?? (ce.position === 'before_char' ? 0 : 1);
    if (cPos !== 0) issues.push(`清空局部变量不在pos=0(当前pos=${cPos})`);
  }

  const memEntries = entries.filter(e => /(日常记忆存储|重大记忆存储)/.test(e.comment || '') && (e.content || '').trim() !== '');
  if (memEntries.some(e => !e.enabled)) issues.push('记忆容器被关');
  if (!isDLC && clearEntries.length > 0 && memEntries.length > 0) {
    const clearHasMem = clearEntries.some(ce => /世界书日常记忆存储|世界书重大记忆存储/.test(ce.content || ''));
    const badMem = memEntries.filter(e => /\{\{getvar::世界书(?:日常|重大)记忆存储\}\}/.test(e.content || '') && !/\{\{setvar::/.test(e.content || ''));
    if (clearHasMem && badMem.length > 0) issues.push(`记忆容器误用getvar致每轮被清空(${badMem.length}条,应为setvar)`);
  }

  const bgEntries = entries.filter(e => /玩家身世背景/.test(e.comment || '') && (e.content || '').trim() !== '');
  for (const bg of bgEntries) {
    if (/<user>/.test(bg.content || '')) issues.push('玩家身世含未闭合<user>');
    if (bg.enabled && (bg.content || '').length < 80) issues.push('空玩家身世被默认开启');
  }

  const pos4PureSetvar = entries.filter(e => {
    if (!e.enabled) return false;
    const posNum = e.extensions?.position;
    if (posNum !== 4 && e.position !== 'at_depth') return false;
    const stripped = (e.content || '').replace(/\{\{(?:setvar|addvar)::[\s\S]*?\}\}/g, '').trim();
    return stripped === '' && /\{\{(?:setvar|addvar)::/.test(e.content || '');
  });
  if (pos4PureSetvar.length > 0) issues.push(`纯setvar在pos=4(${pos4PureSetvar.map(x => x.comment).join(',')})`);

  const emptyMarkers = entries.filter(e => (e.content || '').trim() === '' && /^【.+】$/.test((e.comment || '').trim()));
  const badMarkers = emptyMarkers.filter(e => !e.constant || e.enabled || (e.keys || []).length > 0);
  if (badMarkers.length > 0) issues.push(`空界标配置不规范(${badMarkers.length}条)`);

  if (!isDLC) {
    const vpe = entries.find(e => /<visual_props_engine>/.test(e.content || ''));
    if (!vpe) warns.push('缺<visual_props_engine>');
    else {
      if (/<核心规则[:：][^>]*>[\s\S]*?<visual_props_engine>/.test(vpe.content || '')) issues.push('<visual_props_engine>被误包在<核心规则>内');
      if (/\{\{setvar::visual_props_engine::/.test(vpe.content || '')) issues.push('<visual_props_engine>误用setvar封装');
    }
    const easter = entries.find(e => /<easter_eggs>/.test(e.content || ''));
    if (!easter) warns.push('缺标准<easter_eggs>标签');
    else {
      const starts = [...(easter.content || '').matchAll(/[\[【]来源\s*[:：]\s*(原著|衍生|自创)[\]】]/g)];
      if (starts.length === 0) issues.push('<easter_eggs>话题缺[来源:原著/衍生/自创]标注');
    }

    const stEntry = entries.find(e => /\{\{setvar::status_format::/.test(e.content || '') && !/清空局部变量/.test(e.comment || ''));
    if (!stEntry) issues.push('缺状态栏status_format条目');
    else {
      if (!/<status_format>[\s\S]*<\/status_format>/.test(stEntry.content || '')) issues.push('状态栏缺<status_format>成对标签');
      const ruleComments = ((stEntry.content || '').match(/<!--\s*规则\s*[:：]/g) || []).length;
      if (ruleComments < 6) issues.push(`状态栏规则注释不足(${ruleComments}条)`);
    }

    const allOpenings = [d.first_mes, ...(d.alternate_greetings || [])].filter(Boolean);
    const badOpenings = allOpenings.filter(o => !/<opening>[\s\S]*<\/opening>/.test(o));
    if (badOpenings.length > 0) issues.push(`开场白缺<opening>标签(${badOpenings.length}/${allOpenings.length})`);
  }

  // 时间线检查
  const tlEntries = entries.filter(e => {
    const c = (e.comment || '').trim();
    const content = e.content || '';
    return ((/时间线/.test(c) && !/^【/.test(c)) || /<world_timeline>/.test(content)) && content.trim() !== '';
  });
  const tlEnabled = tlEntries.filter(e => e.enabled);
  if (isDLC) {
    if (tlEnabled.length > 0) issues.push(`DLC时间线默认开启(${tlEnabled.length}条)`);
  } else {
    if (tlEntries.length > 0 && tlEnabled.length === 0) issues.push(`时间线全关(0/${tlEntries.length})`);
    if (tlEnabled.length > 1) issues.push(`多条时间线同开(${tlEnabled.length}/${tlEntries.length})`);
  }
  if (tlEntries.some(e => e.constant && (e.keys || []).length > 0)) issues.push('常驻时间线混填关键词');

  let tlUnder9 = 0, tlNoSandbox = 0, tlDateBack = 0, tl1970 = 0, tlNoise = 0, tlBadCode = 0;
  let tlNoiseExample = '';
  for (const tl of tlEntries) {
    const c = tl.content || '';
    const nonEmptyLines = c.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const evLines = nonEmptyLines.filter(l => /^-\s*事件/.test(l));
    const noiseLines = nonEmptyLines.filter(l => l !== '<world_timeline>' && l !== '</world_timeline>' && !/^-\s*事件/.test(l));
    if (noiseLines.length > 0) {
      tlNoise++;
      if (!tlNoiseExample) tlNoiseExample = `${tl.comment}=>"${noiseLines[0].slice(0, 35)}"`;
    }
    if (evLines.length < 9) tlUnder9++;
    if (!/^\s*-\s*事件\s*A(?:\d*)\s*:/m.test(c)) tlBadCode++;
    if (!/沙盒模式\s*\([^)]*-\s*∞\)/.test(c)) tlNoSandbox++;
    if (/1970年1月1日/.test(c)) tl1970++;
    const dates = [...c.matchAll(/(?<![前-])(\d{3,4})年(\d{1,2})月(\d{1,2})日/g)].map(m => Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]));
    for (let i = 1; i < dates.length; i++) {
      if (dates[i] < dates[i - 1]) { tlDateBack++; break; }
    }
  }
  if (tlNoise > 0) issues.push(`时间线含非格式杂项头/尾注(${tlNoise}/${tlEntries.length}卷,例:${tlNoiseExample})`);
  if (tlBadCode > 0) issues.push(`时间线事件编号未从A/A1开始(${tlBadCode}/${tlEntries.length}卷)`);
  if (tlUnder9 > 0) issues.push(`时间线事件节点<9(${tlUnder9}/${tlEntries.length}卷)`);
  if (tlNoSandbox > 0) issues.push(`时间线缺沙盒尾(${tlNoSandbox}/${tlEntries.length}卷)`);
  if (tl1970 > 0) issues.push(`时间线含1970敷衍纪年(${tl1970}卷)`);
  if (tlDateBack > 0) warns.push(`时间线日期疑似回退(${tlDateBack}/${tlEntries.length}卷)`);

  // 角色检查
  const roleEntries = entries.filter(e => {
    const cm = (e.comment || '').trim();
    const ct = e.content || '';
    if (!ct.trim() || /^【.*(?:起始|结尾)】$/.test(cm)) return false;
    return /^(?:【?(?:女性|男性|其他|神兽)?角色[:：]|异种[:：]|女 |男 )/.test(cm) || /<[^<>/]+character>/i.test(ct) || /^<角色[:：]/.test(ct.trim());
  });
  const roleLockedStoryScene = roleEntries.filter(e => [...(e.keys || []), ...(e.secondary_keys || [])].some(k => typeof k === 'string' && /story[·_]?scene/.test(k)));
  if (roleLockedStoryScene.length > 0) issues.push(`角色锁在<story_scene>(${roleLockedStoryScene.length}/${roleEntries.length})`);
  const pLDeadlock = entries.filter(e => [...(e.keys || []), ...(e.secondary_keys || [])].some(k => typeof k === 'string' && k.includes('[^\\p{L}')));
  if (pLDeadlock.length > 0) issues.push(`[^\\p{L}]中文死锁正则(${pLDeadlock.length}条)`);

  let dupPsychSlot = 0, missPsychSlot = 0, roleSlashTag = 0, maleFemaleLeak = 0, fakeShortDialogue = 0, miss16Core = 0, badCharTag = 0;
  const bareSingleKeys = [];
  const persDupMap = new Map();
  const behDupMap = new Map();

  for (const e of roleEntries) {
    const c = e.content || '';
    if (!checkPairedTag(c, /<(\/?)\s*([^<>/]+?\s*character)\s*>/g)) badCharTag++;
    const nC = (c.match(/^\s*-\s*Need\s*[:：]/gim) || []).length;
    const tC = (c.match(/^\s*-\s*Trauma\s*[:：]/gim) || []).length;
    const dC = (c.match(/^\s*-\s*Defense\s*[:：]/gim) || []).length;
    const trC = (c.match(/^\s*-\s*Trigger\s*[:：]/gim) || []).length;
    if (nC > 1 || tC > 1 || dC > 1 || trC > 1) dupPsychSlot++;
    if (nC === 0 || tC === 0 || dC === 0 || trC === 0) missPsychSlot++;
    const firstLine = c.trim().split('\n')[0] || '';
    if (/^<[^>]*\/[^>]*>/.test(firstLine)) roleSlashTag++;

    const missF = REQUIRED_CHAR_16.filter(k => !new RegExp(`^\\s*${k.replace(':', '')}\\s*:`, 'm').test(c));
    if (missF.length >= 3) miss16Core++;

    const pm = (c.match(/^\s*性格特征\s*:\s*([^\n]+)/m) || [])[1]?.trim();
    if (pm && pm !== '原典未载' && pm.length >= 8) persDupMap.set(pm, (persDupMap.get(pm) || 0) + 1);
    const bm = (c.match(/^\s*行为与表达特征\s*:\s*\r?\n\s*-\s*([^\n]+)/m) || [])[1]?.trim();
    if (bm && bm !== '原典未载' && bm.length >= 10) behDupMap.set(bm, (behDupMap.get(bm) || 0) + 1);

    if (/^\s*性别\s*:\s*男/m.test(c)) {
      const lookLines = c.split(/\r?\n/).filter(l => /^\s*(?:胸部|下装|鞋子)\s*:/.test(l)).join(' ');
      if (/(及膝裙|百褶裙|连衣裙|长筒袜|高跟鞋|曲线优美|丰满挺拔|罩杯)/.test(lookLines)) maleFemaleLeak++;
    }

    const diagBlock = (c.match(/^\s*对话范例\s*:[\s\S]*?(?=<\/|$)/m) || [''])[0];
    if (diagBlock) {
      const qLines = diagBlock.split(/\r?\n/).map(x => x.trim()).filter(x => /^[-\s]*[“「"]/.test(x));
      const tinyQ = qLines.filter(q => q.replace(/^[-*\s“”「」"]+|[“”「」"\s]+$/g, '').length < 6).length;
      if (tinyQ >= 2) fakeShortDialogue++;
    }

    for (const k of (e.keys || [])) {
      const ks = String(k).trim();
      if (!/^\/.+\/[gimsuy]*$/.test(ks) && ks.length === 1) bareSingleKeys.push(`${e.comment}:${ks}`);
    }
  }
  if (badCharTag > 0) issues.push(`角色character标签未配对闭合(${badCharTag}条)`);
  if (dupPsychSlot > 0) issues.push(`心理模型重复槽位(${dupPsychSlot}条)`);
  if (missPsychSlot > 0) issues.push(`角色缺心理4槽(${missPsychSlot}/${roleEntries.length}条)`);
  if (miss16Core > 0) issues.push(`角色严重缺标准16字段(${miss16Core}/${roleEntries.length}条)`);
  if (roleSlashTag > 0) issues.push(`角色首行XML标签含斜杠(${roleSlashTag}条)`);
  if (maleFemaleLeak > 0) issues.push(`男性角色疑被错套女装模板(${maleFemaleLeak}条)`);
  if (fakeShortDialogue > 0) issues.push(`角色对话范例含多句<6字伪台词(${fakeShortDialogue}条)`);
  if (bareSingleKeys.length > 0) issues.push(`角色含裸单字key(${bareSingleKeys.length}处:${bareSingleKeys.slice(0, 5).join(',')})`);
  const maxPersDup = Math.max(0, ...persDupMap.values());
  const maxBehDup = Math.max(0, ...behDupMap.values());
  if (maxPersDup >= 5) issues.push(`批量套壳假人:${maxPersDup}位角色复制同一性格特征`);
  if (maxBehDup >= 5) issues.push(`批量套壳假人:${maxBehDup}位角色复制同一行为与表达特征`);

  const checkSectionGender = (secName, badPattern, label) => {
    const i1 = entries.findIndex(e => new RegExp(`^【${secName}[:：]起始】`).test((e.comment || '').trim()));
    const i2 = entries.findIndex(e => new RegExp(`^【${secName}[:：]结尾】`).test((e.comment || '').trim()));
    if (i1 !== -1 && i2 !== -1 && i1 !== i2) {
      const slice = entries.slice(Math.min(i1, i2) + 1, Math.max(i1, i2));
      const bad = slice.filter(e => badPattern.test(e.content || '')).length;
      if (bad > 0) issues.push(`${label}(${bad}条)`);
    }
  };
  checkSectionGender('女性角色', /性别\s*[:：]\s*(?:男|雄)/, '女性分区含男/雄性');
  checkSectionGender('男性角色', /性别\s*[:：]\s*(?:女|雌)/, '男性分区含女/雌性');

  let regexCompileErr = 0, useRegexMismatch = 0, nokey = 0, badHeadings = 0, settingColonTag = 0, settingStoryScene = 0, daibuCount = 0, settingNoH2 = 0, placeNoH2 = 0;
  const statusPosLabels = [];

  for (const e of entries) {
    const ks = e.keys || [];
    const sks = e.secondary_keys || [];
    const allKs = [...ks, ...sks];
    let hasRe = false;
    for (const k of allKs) {
      if (typeof k === 'string' && /^\/.+\/[gimsuy]*$/.test(k.trim())) {
        hasRe = true;
        const r = parseSTRegex(k.trim());
        if (r && r.error) regexCompileErr++;
      }
    }
    if (e.use_regex !== hasRe) useRegexMismatch++;
    if (!e.constant && ks.length === 0) nokey++;
    if (/^(#{1,4})[^\s#]/m.test(e.content || '')) badHeadings++;
    if (/<(?:核心)?设定[:：]/.test(e.content || '')) settingColonTag++;
    if (/<设定_/.test(e.content || '') && !/^##\s+\S/m.test(e.content || '')) settingNoH2++;
    if (/<地点[:：]/.test(e.content || '') && !/^##\s+\S/m.test(e.content || '')) placeNoH2++;
    if (/^(?:核心)?设定[:：_]/.test((e.comment || '').trim()) && allKs.some(k => typeof k === 'string' && k.includes('story_scene'))) settingStoryScene++;
    if (/【待补】|\bTODO\b|\bundefined\b/i.test(e.content || '')) daibuCount++;
    if (/\{\{setvar::status_format::/.test(e.content || '')) {
      for (const line of (e.content || '').split('\n')) {
        if (/(?:当前位置|当前坐标|当前地盘方位|当前地界|战地位置)/.test(line)) {
          const lm = line.match(/([^|\n:：]{2,14})\s*[:：]/);
          if (lm) statusPosLabels.push(lm[1].trim());
        }
      }
    }
  }
  if (regexCompileErr > 0) issues.push(`正则编译报错(${regexCompileErr}条)`);
  if (useRegexMismatch > 0) issues.push(`use_regex错配(${useRegexMismatch}条)`);
  if (nokey > 0) issues.push(`制卡台nokey报错(${nokey}条)`);
  if (badHeadings > 0) issues.push(`#标题缺空格(${badHeadings}条)`);
  if (settingColonTag > 0) issues.push(`<设定:旧标签>(${settingColonTag}条)`);
  if (settingNoH2 > 0) issues.push(`设定缺##标题(${settingNoH2}条)`);
  if (placeNoH2 > 0) issues.push(`地点缺##标题(${placeNoH2}条)`);
  if (settingStoryScene > 0) issues.push(`设定锁story_scene(${settingStoryScene}条)`);
  if (daibuCount > 0) issues.push(`含裸【待补】/TODO/undefined(${daibuCount}条)`);

  // 地点仿真与撞车
  const placeEntries = entries.filter(e => (/^地点[:：]/.test((e.comment || '').trim()) || /<地点[:：]/.test(e.content || '')) && (e.content || '').trim() !== '');
  const placeWithGroup = placeEntries.filter(e => Boolean(e.extensions?.group));
  const placeNoStatus = placeEntries.filter(e => {
    const rks = (e.keys || []).filter(k => typeof k === 'string' && /^\/.+\/[gimsuy]*$/.test(k.trim()));
    return rks.length > 0 && !rks.some(k => k.includes('<status>'));
  });
  if (placeEntries.length > 0 && placeWithGroup.length === 0) issues.push(`地点全未设互斥组(0/${placeEntries.length})`);
  if (placeNoStatus.length > 0) issues.push(`地点正则缺<status>防跨块外壳(${placeNoStatus.length}/${placeEntries.length})`);

  const testLabels = statusPosLabels.length ? statusPosLabels : ['📍当前位置'];
  let placeSimFail = 0;
  for (const pe of placeEntries) {
    const rks = (pe.keys || []).filter(k => typeof k === 'string' && /^\/.+\/[gimsuy]*$/.test(k.trim()));
    if (!rks.length) continue;
    const clean = (pe.comment || '').replace(/^地点[:：]\s*/, '').replace(/[（(][^）)]*[）)]/g, '').trim();
    const ok = testLabels.some(lbl => {
      const fake = `<status>\n${lbl}：${clean}\n</status>`;
      return rks.some(rk => { const re = parseSTRegex(rk); return re && !re.error && re.test(fake); });
    });
    if (!ok) placeSimFail++;
  }
  if (placeSimFail > 0) warns.push(`地点全名状态栏仿真未命中(${placeSimFail}/${placeEntries.length})`);

  let placeCollisions = 0;
  const microLbl = testLabels[testLabels.length - 1];
  for (const pe of placeWithGroup) {
    const clean = (pe.comment || '').replace(/^地点[:：]\s*/, '').replace(/[（(][^）)]*[）)]/g, '').trim();
    const fake = `<status>\n${microLbl}：${clean}\n</status>`;
    const grp = pe.extensions.group;
    const matched = placeWithGroup.filter(other => other.extensions.group === grp && (other.keys || []).some(rk => {
      const re = parseSTRegex(rk);
      return re && !re.error && re.test(fake);
    }));
    if (matched.length > 1) placeCollisions++;
  }
  if (placeCollisions > 0) warns.push(`同组地点撞车(${placeCollisions}处)`);

  // 核心规则替换表
  const worldRuleEntries = entries.filter(e => /<核心规则[:：]/.test(e.content || ''));
  let badWorldRules = 0;
  for (const wr of worldRuleEntries) {
    if (effectiveReplacementCount(wr.content || '') < 8) badWorldRules++;
  }
  if (badWorldRules > 0) issues.push(`核心规则有效替换行<8条(${badWorldRules}/${worldRuleEntries.length})`);

  // 可选酒馆目录同步校验
  if (stDataDir && fs.existsSync(stDataDir)) {
    const stCharPath = path.join(stCharDir, f);
    if (!fs.existsSync(stCharPath) || fs.statSync(stCharPath).size !== fs.statSync(full).size) issues.push('未同步到酒馆characters');
    if (fs.existsSync(path.join(stThumbDir, f))) issues.push('酒馆仍有缩略图缓存');
    if (stWorlds.has(book.name)) {
      try {
        const wj = JSON.parse(fs.readFileSync(path.join(stWorldDir, `${book.name}.json`), 'utf8'));
        const topIsObj = wj.entries && !Array.isArray(wj.entries) && typeof wj.entries === 'object';
        const origIsArr = Array.isArray(wj.originalData?.entries);
        if (!topIsObj) issues.push('ST/worlds顶层entries非对象');
        if (!origIsArr) issues.push('ST/worlds缺originalData.entries数组');
        if (topIsObj && Object.keys(wj.entries).length !== entries.length) issues.push(`ST/worlds条目数(${Object.keys(wj.entries).length})!=卡内(${entries.length})`);
      } catch (e) {
        issues.push(`ST/worlds JSON损坏:${e.message}`);
      }
    } else {
      warns.push(`ST/worlds未见同步文件:${book.name}.json`);
    }
  }

  summary.push({ f, total: entries.length, issues, warns, worldName: book.name, tlEnabled: tlEnabled.map(x => x.comment), dims: `${w}x${h}` });
}

let passCount = 0;
for (const s of summary) {
  if (s.issues.length === 0) passCount++;
  const statusIcon = s.issues.length === 0 ? (s.warns.length ? '🟡 PASS(有警告)' : '✅ PASS') : `❌ ${s.issues.length}项硬错`;
  console.log(`[${statusIcon}] ${s.f} (${s.total}条 | ${s.dims} | 绑定书:${s.worldName})`);
  if (s.tlEnabled.length > 0) console.log(`    默认时间线: ${s.tlEnabled.join(' | ')}`);
  for (const iss of s.issues) console.log(`    [ERROR] ${iss}`);
  for (const w of s.warns) console.log(`    [WARN]  ${w}`);
}

console.log(`\n=== 统计：0 硬错通过 ${passCount} / ${summary.length} 张 ===`);
let coverDup = 0;
for (const [h, list] of coverMap.entries()) {
  if (list.length > 1) {
    coverDup++;
    console.log(`  ⚠️ 共用同一封面(${h.slice(0, 8)}): ${list.join(', ')}`);
  }
}
if (coverDup === 0) console.log(`  ✅ 全部 ${allFiles.length} 张卡封面互不重复，0 串图！`);
if (passCount < summary.length) process.exitCode = 1;
