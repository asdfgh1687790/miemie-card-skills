#!/usr/bin/env node
'use strict';

/**
 * 咩咩大世界角色卡 · 确定性分片蓝图编译器 (compile_card.js)
 *
 * 定位：把所有格式/标签/正则/变量契约/账本对账/厚度底线/防套壳/双块PNG/酒馆双结构全部收口为确定性编译，
 * 支持小卡单会话直出、大卡多子代理并行分片写 JSON（零文件冲突、零并发串扰）、以及千条级超巨型卡增量编译。
 *
 * 用法：
 *   node compile_card.js "<blueprint目录>"                           # 全量严格编译 + 同步酒馆 + 自动跑 audit v3
 *   node compile_card.js "<blueprint目录>" --allow-partial           # 阶段性编译（跳过账本缺口硬拦，仅提示）
 *   node compile_card.js "<blueprint目录>" --no-sync                 # 仅编译到版本库与指定目录，不覆写酒馆
 *   node compile_card.js "<blueprint目录>" --out-dir "<目录>"        # 指定终版 PNG 输出目录
 *   node compile_card.js --status "<blueprint目录>"                  # 查看账本进度看板（缺谁/多谁/各分片条数）
 *   node compile_card.js --check-file "<单个分片JSON路径>"            # 50ms 单片极速质检（每写完一片必跑）
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const lib = require(path.join(__dirname, 'card_builder_lib.js'));

const AUDIT_SCRIPT = path.join(__dirname, 'audit_latest_cards.js');

function readJson(p) {
  const txt = fs.readFileSync(p, 'utf8');
  try {
    return JSON.parse(txt);
  } catch (e) {
    throw new Error(`JSON 语法错误 [${p}]: ${e.message}`);
  }
}

function listJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.json') && !f.startsWith('_'))
    .sort()
    .map(f => path.join(dir, f));
}

function atomicWriteFile(destPath, data, encoding) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp.${process.pid}.${Date.now()}`;
  if (encoding) fs.writeFileSync(tmpPath, data, encoding);
  else fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, destPath);
}

/**
 * 支持原始条目直通（rawEntry）或标准结构化蓝图对象
 * （便于 extract_to_blueprint.js 无损反解老卡的精细定制条，同时对所有新写结构化对象强制编译）
 */
function inferShardKind(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  if (norm.includes('/02_settings/')) return 'setting';
  if (norm.includes('/03_locations/')) return 'location';
  if (norm.includes('/04_timelines/')) return 'timeline';
  if (norm.includes('/05_characters/')) {
    const bn = path.basename(norm).toLowerCase();
    if (bn.startsWith('female')) return 'char_female';
    if (bn.startsWith('male')) return 'char_male';
    return 'char_other';
  }
  if (norm.endsWith('/01_system.json')) return 'system';
  if (norm.endsWith('/00_meta.json')) return 'meta';
  if (norm.endsWith('/00_manifest.json')) return 'manifest';
  return 'unknown';
}

function findBlueprintDirFromFile(filePath) {
  let cur = path.dirname(path.resolve(filePath));
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(cur, '00_meta.json'))) return cur;
    cur = path.dirname(cur);
  }
  return null;
}

function compileCharItem(item, expectedBucket, thresholds) {
  if (item && item.rawEntry) {
    return item.rawEntry;
  }
  // 强制分区与性别一致
  const g = String(item.gender || '').trim();
  if (expectedBucket === 'female' && /^(男|雄)/.test(g)) {
    throw new Error(`[女性分区性别错乱] "${item.name}" 放在女性分片但性别为 "${g}"`);
  }
  if (expectedBucket === 'male' && /^(女|雌)/.test(g)) {
    throw new Error(`[男性分区性别错乱] "${item.name}" 放在男性分片但性别为 "${g}"`);
  }
  // 禁止“对主角的态度”私设字段
  const rawKeys = Object.keys(item || {});
  const badProtagKey = rawKeys.find(k => /对.{1,6}的态度/.test(k));
  if (badProtagKey) {
    throw new Error(`[角色:${item.name}] 严禁私设主角中心化字段 "${badProtagKey}"`);
  }

  const entry = lib.renderCharV2(item);
  // 校验四槽每槽实质字数 & 总字数厚度
  const minLen = thresholds.minCharLength ?? 450;
  if (entry.content.length < minLen) {
    throw new Error(`[角色:${item.name}] 正文内容过短 (${entry.content.length}字 < ${minLen}字底线)，请充实描写，拒绝空壳角色`);
  }
  for (const slot of ['Trauma', 'Defense', 'Trigger', 'Need']) {
    const m = entry.content.match(new RegExp(`^\\s*-\\s*${slot}\\s*:\\s*([^\\n]+)`, 'm'));
    const val = m ? m[1].trim() : '';
    if (val.length < 10) {
      throw new Error(`[角色:${item.name}] 心理模型 ${slot} 过于敷衍 (${val.length}字 < 10字): "${val}"`);
    }
  }
  return entry;
}

function compileSettingItem(item, thresholds) {
  if (item && item.rawEntry) return item.rawEntry;
  const entry = lib.renderSetting(item);
  const minLen = thresholds.minSettingLength ?? 150;
  if (entry.content.length < minLen) {
    throw new Error(`[设定:${item.name}] 正文过短 (${entry.content.length}字 < ${minLen}字底线)，请展开机理、限制与代价`);
  }
  return entry;
}

function compileLocationItem(item, meta, thresholds) {
  if (item && item.rawEntry) return item.rawEntry;
  const locObj = {
    ...item,
    group: item.isMacro ? '' : (item.group || meta.locationGroup || 'active_location'),
    fieldPattern: item.fieldPattern || meta.locationFieldPattern || '(?:当前)?(?:战地)?(?:位置|坐标|地界|地盘方位|街区|方位)',
    testLabel: item.testLabel || meta.locationTestLabel || '📍当前位置',
  };
  // 支持声明式 excludeAfter（自动给主名加负向前瞻防同组前缀撞车）
  if (!locObj.customRegex && Array.isArray(item.excludeAfter) && item.excludeAfter.length > 0) {
    const cleanName = String(item.name || '').replace(/[（(][^）)]*[）)]/g, '').trim();
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const neg = `(?!${item.excludeAfter.map(esc).join('|')})`;
    const rest = (item.aliases || []).filter(Boolean).map(esc);
    locObj.rawPatterns = [`${esc(cleanName)}${neg}`, ...rest];
  }
  const entry = lib.renderLocation(locObj);
  const minLen = thresholds.minLocationLength ?? 150;
  if (entry.content.length < minLen) {
    throw new Error(`[地点:${item.name}] 正文过短 (${entry.content.length}字 < ${minLen}字底线)，请补足客观风貌与感官细节`);
  }
  return entry;
}

function compileTimelineItem(item, thresholds) {
  if (item && item.rawEntry) {
    // 即便是 rawEntry 也强检无杂项头、>=9 节点与沙盒尾
    const c = item.rawEntry.content || '';
    const nonEmpty = c.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const noise = nonEmpty.filter(l => l !== '<world_timeline>' && l !== '</world_timeline>' && !/^-\s*事件/.test(l));
    if (noise.length > 0) {
      throw new Error(`[时间线:${item.rawEntry.comment}] 含非格式杂项行: "${noise[0].slice(0, 50)}"`);
    }
    return item.rawEntry;
  }
  const minNodes = item.minNodes ?? thresholds.minTimelineNodes ?? 9;
  const entry = lib.renderTimeline({ ...item, minNodes });
  // 校验禁止“前XX年”倒流与单条事件厚度
  if (/\([^)]*前\d+年/.test(entry.content)) {
    throw new Error(`[时间线:${item.comment}] 严禁使用“前XX年”倒流纪年（制卡台桌面端只认无符号正整数会判日期回退），请改用正数单向递增纪元！`);
  }
  const minLen = thresholds.minTimelineLength ?? 800;
  if (entry.content.length < minLen) {
    throw new Error(`[时间线:${item.comment}] 总字数偏少 (${entry.content.length}字 < ${minLen}字底线)，请展开每个微情境节点的动作与因果`);
  }
  const evs = Array.isArray(item.events) ? item.events : [];
  const tinyEv = evs.find(e => String(e.text || '').trim().length < 25);
  if (tinyEv) {
    throw new Error(`[时间线:${item.comment}] 事件 "${tinyEv.title}" 内容过短 (<25字)，拒绝大纲式敷衍`);
  }
  return entry;
}

function checkSingleFile(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    console.error(`[ERROR] 文件不存在: ${abs}`);
    process.exit(1);
  }
  const kind = inferShardKind(abs);
  const bpDir = findBlueprintDirFromFile(abs);
  const meta = bpDir && fs.existsSync(path.join(bpDir, '00_meta.json')) ? readJson(path.join(bpDir, '00_meta.json')) : {};
  const manifest = bpDir && fs.existsSync(path.join(bpDir, '00_manifest.json')) ? readJson(path.join(bpDir, '00_manifest.json')) : {};
  const data = readJson(abs);
  const errors = [];
  let count = 0;

  try {
    if (kind === 'setting') {
      if (!Array.isArray(data)) throw new Error('设定分片必须是数组 [...]');
      data.forEach((it, idx) => {
        try { compileSettingItem(it, manifest); count++; } catch (e) { errors.push(`#${idx}: ${e.message}`); }
      });
    } else if (kind === 'location') {
      if (!Array.isArray(data)) throw new Error('地标分片必须是数组 [...]');
      const built = [];
      data.forEach((it, idx) => {
        try { built.push(compileLocationItem(it, meta, manifest)); count++; } catch (e) { errors.push(`#${idx}: ${e.message}`); }
      });
      if (built.length > 1) {
        try { lib.assertNoLocationCollisions(built, meta.locationTestLabel || '📍当前位置'); } catch (e) { errors.push(e.message); }
      }
    } else if (kind === 'timeline') {
      if (!Array.isArray(data)) throw new Error('时间线分片必须是数组 [...]');
      data.forEach((it, idx) => {
        try { compileTimelineItem(it, manifest); count++; } catch (e) { errors.push(`#${idx}: ${e.message}`); }
      });
    } else if (kind.startsWith('char_')) {
      if (!Array.isArray(data)) throw new Error('角色分片必须是数组 [...]');
      const bucket = kind.replace('char_', '');
      const built = [];
      data.forEach((it, idx) => {
        try { built.push(compileCharItem(it, bucket, manifest)); count++; } catch (e) { errors.push(`#${idx}: ${e.message}`); }
      });
      // 单片内反套壳检查
      const persMap = new Map(), behMap = new Map();
      for (const ce of built) {
        const pm = (ce.content.match(/^性格特征\s*:\s*([^\n]+)/m) || [])[1]?.trim();
        const bm = (ce.content.match(/^行为与表达特征\s*:\s*\n\s*-\s*([^\n]+)/m) || [])[1]?.trim();
        if (pm && pm !== '原典未载') persMap.set(pm, (persMap.get(pm) || 0) + 1);
        if (bm && bm !== '原典未载') behMap.set(bm, (behMap.get(bm) || 0) + 1);
      }
      for (const [k, v] of persMap) if (v >= 3) errors.push(`本分片内 ${v} 位角色套用相同性格特征("${k.slice(0, 25)}")`);
      for (const [k, v] of behMap) if (v >= 3) errors.push(`本分片内 ${v} 位角色套用相同行为与表达特征("${k.slice(0, 25)}")`);
    } else if (kind === 'system') {
      if (!meta.isDLC) {
        (data.coreRules || []).forEach((cr, idx) => {
          try { cr.rawEntry ? cr.rawEntry : lib.renderCoreRule(cr); count++; } catch (e) { errors.push(`coreRules[${idx}]: ${e.message}`); }
        });
        if (data.easterEggs) {
          try { data.easterEggs.rawEntry ? data.easterEggs.rawEntry : lib.renderEasterEggs(data.easterEggs); count++; } catch (e) { errors.push(`easterEggs: ${e.message}`); }
        }
        if (data.visualPropsEngine && (data.visualPropsEngine.rawEntry || data.visualPropsEngine.body)) {
          try { data.visualPropsEngine.rawEntry ? data.visualPropsEngine.rawEntry : lib.renderVisualPropsEngine(data.visualPropsEngine); count++; } catch (e) { errors.push(`visualPropsEngine: ${e.message}`); }
        }
        try { lib.buildSystemEntries(data); count++; } catch (e) { errors.push(`systemEntries: ${e.message}`); }
      }
    } else {
      console.log(`[INFO] 校验基础 JSON 语法通过 (${kind}): ${abs}`);
      process.exit(0);
    }
  } catch (e) {
    errors.push(e.message);
  }

  if (errors.length > 0) {
    console.error(`[❌ CHECK FAILED] ${path.basename(abs)} (${kind}, ${errors.length} 处错误):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`[✅ CHECK PASS] ${path.basename(abs)} (${kind}, ${count} 条全部合规)`);
}

function loadBlueprint(bpDir) {
  const absBp = path.resolve(bpDir);
  if (!fs.existsSync(path.join(absBp, '00_meta.json'))) {
    throw new Error(`找不到 00_meta.json，请先运行 init_card.js 或检查路径: ${absBp}`);
  }
  const meta = readJson(path.join(absBp, '00_meta.json'));
  const manifest = fs.existsSync(path.join(absBp, '00_manifest.json')) ? readJson(path.join(absBp, '00_manifest.json')) : { strictCheck: false };
  const system = fs.existsSync(path.join(absBp, '01_system.json')) ? readJson(path.join(absBp, '01_system.json')) : {};

  const loadDirItems = (sub) => {
    const out = [];
    for (const f of listJsonFiles(path.join(absBp, sub))) {
      const arr = readJson(f);
      if (!Array.isArray(arr)) throw new Error(`分片文件必须是数组: ${f}`);
      arr.forEach((item, idx) => out.push({ file: path.basename(f), idx, item }));
    }
    return out;
  };

  const settings = loadDirItems('02_settings');
  const locations = loadDirItems('03_locations');
  const timelines = loadDirItems('04_timelines');

  const charFiles = listJsonFiles(path.join(absBp, '05_characters'));
  const chars = { female: [], male: [], other: [] };
  for (const f of charFiles) {
    const bn = path.basename(f).toLowerCase();
    const bucket = bn.startsWith('female') ? 'female' : (bn.startsWith('male') ? 'male' : 'other');
    const arr = readJson(f);
    if (!Array.isArray(arr)) throw new Error(`角色分片必须是数组: ${f}`);
    arr.forEach((item, idx) => chars[bucket].push({ file: path.basename(f), idx, item }));
  }

  return { absBp, meta, manifest, system, settings, locations, timelines, chars };
}

function normalizeName(s) {
  return String(s || '')
    .replace(/^(?:【?(?:女性|男性|其他|神兽|异形使徒)?角色[:：]|异种[:：]|女 |男 |地点[:：]|(?:核心)?设定[:：])/, '')
    .replace(/】$/, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
}

function getItemName(item) {
  if (item.rawEntry) return normalizeName(item.rawEntry.comment || '');
  return normalizeName(item.name || item.comment || '');
}

function diffAgainstManifest(manifest, bp) {
  const report = { missing: [], extra: [], totalExpected: 0, totalActual: 0 };
  const checkBucket = (label, expectedList, actualItems) => {
    const exp = (expectedList || []).map(x => normalizeName(typeof x === 'string' ? x : x.name)).filter(Boolean);
    if (exp.length === 0) return;
    const actNames = actualItems.map(x => getItemName(x.item));
    const actSet = new Set(actNames);
    const expSet = new Set(exp);
    report.totalExpected += exp.length;
    report.totalActual += actNames.length;
    const miss = exp.filter(n => !actSet.has(n));
    const extra = actNames.filter(n => !expSet.has(n));
    if (miss.length) report.missing.push({ label, items: miss });
    if (extra.length) report.extra.push({ label, items: extra });
  };

  checkBucket('女性角色', manifest.characters?.female, bp.chars.female);
  checkBucket('男性角色', manifest.characters?.male, bp.chars.male);
  checkBucket('其他角色', manifest.characters?.other, bp.chars.other);
  checkBucket('核心设定', manifest.settings, bp.settings);
  checkBucket('地理地标', manifest.locations, bp.locations);
  checkBucket('剧情时间线', manifest.timelines, bp.timelines);
  return report;
}

function printStatus(bpDir) {
  const bp = loadBlueprint(bpDir);
  const diff = diffAgainstManifest(bp.manifest, bp);
  console.log(`=== 蓝图进度看板: ${bp.meta.cardName} (${bp.meta.worldBookName}) ===`);
  console.log(`  设定: ${bp.settings.length} | 地标: ${bp.locations.length} | 时间线: ${bp.timelines.length}`);
  console.log(`  角色: 共 ${bp.chars.female.length + bp.chars.male.length + bp.chars.other.length} (女=${bp.chars.female.length}, 男=${bp.chars.male.length}, 其他=${bp.chars.other.length})`);
  if (diff.totalExpected > 0) {
    console.log(`  账本登记: ${diff.totalExpected} 项 | 实际已写: ${diff.totalActual} 项`);
    if (diff.missing.length === 0 && diff.extra.length === 0) {
      console.log('  ✅ 与 00_manifest.json 100% 对账一致！');
    } else {
      for (const m of diff.missing) console.log(`  [缺写 ${m.label} ${m.items.length}项]: ${m.items.slice(0, 12).join('、')}${m.items.length > 12 ? '...' : ''}`);
      for (const e of diff.extra) console.log(`  [账本外多余 ${e.label} ${e.items.length}项]: ${e.items.slice(0, 12).join('、')}${e.items.length > 12 ? '...' : ''}`);
    }
  } else {
    console.log('  [提示] 00_manifest.json 尚未登记全量清单（请先锁名单再动笔）。');
  }
}

function compileAll(bpDir, flags) {
  const bp = loadBlueprint(bpDir);
  const { meta, manifest, system } = bp;
  const errors = [];

  // 1. 账本强对账（防漏人/漏卷/私自凑数造假）
  const diff = diffAgainstManifest(manifest, bp);
  if (!flags.allowPartial && manifest.strictCheck !== false && diff.totalExpected > 0) {
    for (const m of diff.missing) {
      errors.push(`[账本漏写] ${m.label} 缺 ${m.items.length} 项: ${m.items.slice(0, 10).join('、')}`);
    }
    for (const e of diff.extra) {
      errors.push(`[账本外未登记] ${e.label} 多出 ${e.items.length} 项(严禁凑数造人/串台): ${e.items.slice(0, 10).join('、')}`);
    }
  }

  // 2. 编译各分片条目
  const compiledSettings = [];
  bp.settings.forEach(({ file, idx, item }) => {
    try { compiledSettings.push(compileSettingItem(item, manifest)); } catch (e) { errors.push(`${file}[${idx}]: ${e.message}`); }
  });

  const compiledLocations = [];
  bp.locations.forEach(({ file, idx, item }) => {
    try { compiledLocations.push(compileLocationItem(item, meta, manifest)); } catch (e) { errors.push(`${file}[${idx}]: ${e.message}`); }
  });

  const compiledTimelines = [];
  bp.timelines.forEach(({ file, idx, item }) => {
    try { compiledTimelines.push(compileTimelineItem(item, manifest)); } catch (e) { errors.push(`${file}[${idx}]: ${e.message}`); }
  });

  const compiledChars = { female: [], male: [], other: [] };
  for (const bucket of ['female', 'male', 'other']) {
    bp.chars[bucket].forEach(({ file, idx, item }) => {
      try { compiledChars[bucket].push(compileCharItem(item, bucket, manifest)); } catch (e) { errors.push(`${file}[${idx}]: ${e.message}`); }
    });
  }

  // 3. 编译系统条目（主卡）
  const ruleEntries = [];
  const outputEntries = [];
  const memoryEntries = [];
  let clearEntry = null;

  if (!meta.isDLC) {
    (system.coreRules || []).forEach((cr, idx) => {
      try { ruleEntries.push(cr.rawEntry ? cr.rawEntry : lib.renderCoreRule(cr)); } catch (e) { errors.push(`01_system.coreRules[${idx}]: ${e.message}`); }
    });
    if (system.easterEggs && (system.easterEggs.rawEntry || (system.easterEggs.items || []).length > 0)) {
      try { ruleEntries.push(system.easterEggs.rawEntry ? system.easterEggs.rawEntry : lib.renderEasterEggs(system.easterEggs)); } catch (e) { errors.push(`01_system.easterEggs: ${e.message}`); }
    }
    if (system.visualPropsEngine && (system.visualPropsEngine.rawEntry || system.visualPropsEngine.body)) {
      try { outputEntries.push(system.visualPropsEngine.rawEntry ? system.visualPropsEngine.rawEntry : lib.renderVisualPropsEngine(system.visualPropsEngine)); } catch (e) { errors.push(`01_system.visualPropsEngine: ${e.message}`); }
    }
    try {
      if (system.rawSystemEntries) {
        clearEntry = system.rawSystemEntries.clearEntry;
        if (system.rawSystemEntries.statusEntry) outputEntries.push(system.rawSystemEntries.statusEntry);
        if (system.rawSystemEntries.combatEntry) outputEntries.push(system.rawSystemEntries.combatEntry);
        if (system.rawSystemEntries.dailyMemEntry) memoryEntries.push(system.rawSystemEntries.dailyMemEntry);
        if (system.rawSystemEntries.majorMemEntry) memoryEntries.push(system.rawSystemEntries.majorMemEntry);
        if (system.rawSystemEntries.userBgEntry) memoryEntries.push(system.rawSystemEntries.userBgEntry);
      } else {
        const sys = lib.buildSystemEntries(system);
        clearEntry = sys.clearEntry;
        outputEntries.push(sys.statusEntry);
        if (sys.combatEntry) outputEntries.push(sys.combatEntry);
        memoryEntries.push(sys.dailyMemEntry, sys.majorMemEntry, sys.userBgEntry);
      }
    } catch (e) {
      errors.push(`01_system: ${e.message}`);
    }
  }

  // 4. 跨分片全局冲突仲裁（地点同组撞车 + 角色跨片重名/重复 key）
  if (compiledLocations.length > 1) {
    try {
      lib.assertNoLocationCollisions(compiledLocations, meta.locationTestLabel || '📍当前位置');
    } catch (e) {
      errors.push(e.message);
    }
  }

  const allChars = [...compiledChars.female, ...compiledChars.male, ...compiledChars.other];
  const dupComment = new Map();
  const plainKeyOwners = new Map();
  for (const ch of allChars) {
    const cm = (ch.comment || '').trim();
    if (dupComment.has(cm)) errors.push(`[跨分片重名角色] "${cm}" 重复出现`);
    dupComment.set(cm, 1);
    for (const k of (ch.keys || [])) {
      if (lib.isRegexString(k)) continue;
      // 若有 secondary_keys 门控（如综漫跨作品或分阶段 <wlog>），允许相同主词
      if ((ch.secondary_keys || []).length > 0 || ch.extensions?.group) continue;
      if (!plainKeyOwners.has(k)) plainKeyOwners.set(k, []);
      plainKeyOwners.get(k).push(cm);
    }
  }
  for (const [k, owners] of plainKeyOwners.entries()) {
    if (owners.length > 1) {
      errors.push(`[跨分片触发词撞车] "${k}" 同时属于 [${owners.join(' & ')}]，请改用专属别名或配置 secondary_keys / 互斥组`);
    }
  }

  // 检查开场白 [Location Pool] 中的加粗地名是否能被地标正则命中（仅截取 [Location Pool] 区块，不误扫 Identity/处境池）
  if (!meta.isDLC && compiledLocations.length > 0 && meta.firstMes) {
    const locBlockMatch = String(meta.firstMes).match(/\[Location Pool\][\s\S]*?(?=\n\s*\[(?:Identity|.*Pool|Spawn)|-->|<\/opening>|$)/i);
    const poolMatches = locBlockMatch
      ? [...locBlockMatch[0].matchAll(/^\s*\d+\.\s*\*\*([^*：:]+)\*\*/gm)].map(m => m[1].trim())
      : [];
    const lbl = meta.locationTestLabel || '📍当前位置';
    const missPool = poolMatches.filter(pName => {
      const fake = `<status>\n${lbl}：${pName}\n</status>`;
      return !compiledLocations.some(loc => (loc.keys || []).some(rk => {
        const re = lib.parseSTRegex(rk);
        return re && !re.error && re.test(fake);
      }));
    });
    if (missPool.length > 0) {
      console.warn(`[WARN] first_mes [Location Pool] 中有 ${missPool.length} 处地名未命中任何地标正则: ${missPool.join('、')}`);
    }
  }

  if (errors.length > 0) {
    console.error(`\n❌ 编译失败（共 ${errors.length} 处硬错，已拒绝输出半成品）:`);
    for (const err of errors.slice(0, 30)) console.error(`  - ${err}`);
    if (errors.length > 30) console.error(`  ... 另有 ${errors.length - 30} 处错误`);
    process.exit(1);
  }

  // 5. 按咩咩母版标准段位装配条目并赋予递减 insertion_order（100% 对齐 meemee_core.js SEGMENTS 布局）
  const orderedEntries = [];
  const pushSection = (label, items) => {
    if (!items || items.length === 0) return;
    orderedEntries.push(lib.makeMarker(`【${label}:起始】`));
    for (const it of items) orderedEntries.push(it);
    orderedEntries.push(lib.makeMarker(`【${label}:结尾】`));
  };

  if (clearEntry) orderedEntries.push(clearEntry);
  pushSection('记忆相关', memoryEntries);
  pushSection('输出规则', [...outputEntries, ...compiledTimelines]);
  pushSection('核心规则', ruleEntries);
  pushSection('核心设定', compiledSettings);
  pushSection('女性角色', compiledChars.female);
  pushSection('男性角色', compiledChars.male);
  pushSection('其他角色', compiledChars.other);
  pushSection('地点', compiledLocations);

  const totalN = orderedEntries.length;
  const finalEntries = orderedEntries.map((e, idx) => ({
    ...e,
    id: idx,
    insertion_order: totalN - idx,
    extensions: {
      ...(e.extensions || {}),
      display_index: idx,
    },
  }));

  // 动态生成真实统计的 creator_notes（杜绝虚标人数/卷数）
  const dynamicStats = [
    `【${meta.cardName} | ${meta.worldBookName}】`,
    `条目总计：${finalEntries.length} 条（角色 ${allChars.length} 位[女${compiledChars.female.length}/男${compiledChars.male.length}/其他${compiledChars.other.length}]、设定 ${compiledSettings.length} 条、地标 ${compiledLocations.length} 处、时间线 ${compiledTimelines.length} 卷）`,
    compiledTimelines.length ? `时间线清单：\n${compiledTimelines.map((t, i) => `  ${i + 1}. ${t.enabled ? '[默认开启] ' : ''}${t.comment}`).join('\n')}` : '',
    meta.wenfengFileName ? `可选外置文风：${meta.wenfengFileName}（不内置，按需导入预设/作者注释）` : '',
  ].filter(Boolean).join('\n');

  const creatorNotes = meta.creatorNotes && meta.creatorNotes.trim()
    ? `${meta.creatorNotes.trim()}\n\n${dynamicStats}`
    : dynamicStats;

  // 6. 原子写入并导出 PNG + ST/worlds
  const res = lib.exportCardAndWorld({
    ipFolderName: meta.ipFolderName,
    cardName: meta.cardName,
    description: meta.description,
    worldBookName: meta.worldBookName,
    oldWorldBookNames: meta.oldWorldBookNames || [],
    firstMes: meta.firstMes || '',
    alternateGreetings: meta.alternateGreetings || [],
    creatorNotes,
    postHistoryInstructions: meta.postHistoryInstructions || '',
    entries: finalEntries,
    coverPngPath: meta.coverPngPath,
    wenfengMdContent: meta.wenfengMdContent || null,
    wenfengFileName: meta.wenfengFileName || null,
    isDLC: Boolean(meta.isDLC),
    syncST: !flags.noSync,
    outLatestDir: flags.outDir || null,
  });

  console.log(`\n✅ 编译完成: ${res.cardName} (${res.worldBookName})`);
  console.log(`   条目=${res.entryCount} (角色=${allChars.length}, 设定=${compiledSettings.length}, 地标=${compiledLocations.length}, 时间线=${compiledTimelines.length}) | 封面=${res.coverDims}`);
  console.log(`   成品PNG: ${res.latestPng}`);

  // 7. 自动调用 audit_latest_cards.js v3 终检
  if (!flags.skipAudit && fs.existsSync(AUDIT_SCRIPT)) {
    console.log('\n--- 自动执行 audit_latest_cards.js v3 终检 ---');
    const ar = spawnSync(process.execPath, [AUDIT_SCRIPT, res.latestPng], { stdio: 'inherit', windowsHide: true });
    if (ar.status !== 0) {
      console.error('\n❌ 自动终检未通过（exit code != 0），请修复上述硬错后重跑 compile_card.js！');
      process.exit(ar.status || 1);
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('用法:\n  node compile_card.js "<blueprint目录>" [--allow-partial] [--no-sync] [--out-dir "<目录>"]\n  node compile_card.js --status "<blueprint目录>"\n  node compile_card.js --check-file "<分片JSON>"');
    process.exit(1);
  }
  if (args[0] === '--check-file') {
    checkSingleFile(args[1]);
    return;
  }
  if (args[0] === '--status') {
    printStatus(args[1]);
    return;
  }
  const flags = { allowPartial: false, noSync: false, skipAudit: false, outDir: '' };
  let bpDir = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--allow-partial') flags.allowPartial = true;
    else if (args[i] === '--no-sync') flags.noSync = true;
    else if (args[i] === '--skip-audit') flags.skipAudit = true;
    else if (args[i] === '--out-dir') flags.outDir = args[++i] || '';
    else if (!bpDir) bpDir = args[i];
  }
  compileAll(bpDir, flags);
}

main();
