#!/usr/bin/env node
'use strict';

/**
 * 现有角色卡 PNG 无损反解为分片蓝图工具 (tools/extract_to_blueprint.js)
 * 用法：node tools/extract_to_blueprint.js "<输入.png路径>" [--out "<输出blueprint目录>"] [--shard-size 12]
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_REPO_ROOT = process.env.MIEMIE_REPO_DIR || path.resolve(process.cwd(), '各IP版本库');

function readPngCard(pngPath) {
  const buf = fs.readFileSync(pngPath);
  let off = 8;
  let v2 = null;
  let v3 = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const cd = buf.slice(off + 8, off + 8 + len);
    if (type === 'tEXt') {
      const ni = cd.indexOf(0);
      const kw = cd.toString('ascii', 0, ni);
      if (kw === 'chara') v2 = JSON.parse(Buffer.from(cd.slice(ni + 1).toString('utf8'), 'base64').toString('utf8'));
      if (kw === 'ccv3') v3 = JSON.parse(Buffer.from(cd.slice(ni + 1).toString('utf8'), 'base64').toString('utf8'));
    }
    off += 12 + len;
  }
  if (!v3 && !v2) throw new Error(`PNG 中未找到 chara/ccv3 元数据: ${pngPath}`);
  return { card: v3 || v2, rawBuf: buf };
}

function writeShards(dir, prefix, items, shardSize) {
  fs.mkdirSync(dir, { recursive: true });
  if (items.length === 0) return 0;
  let count = 0;
  for (let i = 0; i < items.length; i += shardSize) {
    count++;
    const num = String(count).padStart(2, '0');
    const slice = items.slice(i, i + shardSize);
    fs.writeFileSync(path.join(dir, `${prefix}_${num}.json`), JSON.stringify(slice, null, 2) + '\n', 'utf8');
  }
  return count;
}

function cleanName(comment) {
  return String(comment || '')
    .replace(/^(?:【?(?:女性|男性|其他|神兽|异形使徒)?角色[:：]|异种[:：]|女 |男 |地点[:：]|(?:核心)?设定[:：])/, '')
    .replace(/】$/, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
}

function main() {
  const args = process.argv.slice(2);
  let pngPath = '';
  let outBpDir = '';
  let shardSize = 12;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') outBpDir = args[++i] || '';
    else if (args[i] === '--shard-size') shardSize = Math.max(5, Number(args[++i] || 12));
    else if (!pngPath) pngPath = args[i];
  }
  if (!pngPath || !fs.existsSync(pngPath)) {
    console.error('用法: node tools/extract_to_blueprint.js "<输入.png路径>" [--out "<输出blueprint目录>"] [--shard-size 12]');
    process.exit(1);
  }

  const { card, rawBuf } = readPngCard(pngPath);
  const d = card.data || card;
  const book = d.character_book || { name: `${d.name || '未命名'} v1.0`, entries: [] };
  const entries = Array.isArray(book.entries) ? book.entries : Object.values(book.entries || {});
  const cardName = d.name || path.basename(pngPath, '.png');
  const ipName = cardName.replace(/ - 沙盒$/, '');
  const isDLC = /DLC/i.test(cardName);

  const bpDir = outBpDir ? path.resolve(outBpDir) : path.join(DEFAULT_REPO_ROOT, ipName, 'blueprint');
  const coverOut = path.join(bpDir, 'cover_extracted.png');
  fs.mkdirSync(bpDir, { recursive: true });
  fs.writeFileSync(coverOut, rawBuf);

  const buckets = {
    settings: [],
    locations: [],
    timelines: [],
    female: [],
    male: [],
    other: [],
    coreRules: [],
    easterEggs: null,
    visualPropsEngine: null,
    rawSystemEntries: {},
  };

  const findRange = (label) => {
    const a = entries.findIndex(e => new RegExp(`^【${label}[:：]起始】`).test((e.comment || '').trim()));
    const b = entries.findIndex(e => new RegExp(`^【${label}[:：]结尾】`).test((e.comment || '').trim()));
    if (a === -1 || b === -1 || a === b) return null;
    return [Math.min(a, b), Math.max(a, b)];
  };
  const fRange = findRange('女性角色');
  const mRange = findRange('男性角色');
  const inRange = (idx, r) => r && idx > r[0] && idx < r[1];
  let locGroup = '';

  entries.forEach((e, idx) => {
    const cm = (e.comment || '').trim();
    const ct = (e.content || '').trim();
    if (!ct && /^【.+】$/.test(cm)) return;

    if (/清空局部变量/.test(cm)) buckets.rawSystemEntries.clearEntry = e;
    else if (/日常记忆存储/.test(cm)) buckets.rawSystemEntries.dailyMemEntry = e;
    else if (/重大记忆存储/.test(cm)) buckets.rawSystemEntries.majorMemEntry = e;
    else if (/玩家身世背景/.test(cm)) buckets.rawSystemEntries.userBgEntry = e;
    else if (/\{\{setvar::status_format::/.test(ct)) buckets.rawSystemEntries.statusEntry = e;
    else if (/\{\{setvar::combat_driver::/.test(ct)) buckets.rawSystemEntries.combatEntry = e;
    else if (/<visual_props_engine>/.test(ct)) buckets.visualPropsEngine = { rawEntry: e };
    else if (/<easter_eggs>/.test(ct) || /话题池/.test(cm)) buckets.easterEggs = { rawEntry: e };
    else if (/^时间线/.test(cm) || /<world_timeline>/.test(ct)) buckets.timelines.push({ rawEntry: e });
    else if (/<核心规则[:：]/.test(ct) || /^核心规则[:：]/.test(cm)) buckets.coreRules.push({ rawEntry: e });
    else if (/^地点[:：]/.test(cm) || /<地点[:：]/.test(ct)) {
      if (!locGroup && e.extensions?.group) locGroup = e.extensions.group;
      buckets.locations.push({ rawEntry: e });
    } else if (/^(?:核心)?设定[:：_]/.test(cm) || /<设定_/.test(ct)) buckets.settings.push({ rawEntry: e });
    else if (/character>/i.test(ct) || /^<角色[:：]/.test(ct) || /^(?:【?(?:女性|男性|其他|神兽)?角色[:：]|异种[:：]|女 |男 )/.test(cm)) {
      if (inRange(idx, fRange) || /^\s*性别\s*[:：]\s*女/m.test(ct)) buckets.female.push({ rawEntry: e });
      else if (inRange(idx, mRange) || /^\s*性别\s*[:：]\s*男/m.test(ct)) buckets.male.push({ rawEntry: e });
      else buckets.other.push({ rawEntry: e });
    } else {
      buckets.coreRules.push({ rawEntry: e });
    }
  });

  const meta = {
    ipFolderName: ipName,
    cardName,
    description: d.description || '',
    worldBookName: book.name || `${cardName} v1.0`,
    oldWorldBookNames: [],
    isDLC,
    coverPngPath: coverOut.replace(/\\/g, '/'),
    locationGroup: locGroup || `${ipName}_active_location`,
    locationFieldPattern: '(?:当前)?(?:战地)?(?:位置|坐标|地界|地盘方位|街区|方位)',
    locationTestLabel: '📍当前位置',
    creatorNotes: d.creator_notes || '',
    postHistoryInstructions: d.post_history_instructions || '',
    firstMes: d.first_mes || '',
    alternateGreetings: Array.isArray(d.alternate_greetings) ? d.alternate_greetings : [],
    wenfengFileName: null,
    wenfengMdContent: null,
  };
  fs.writeFileSync(path.join(bpDir, '00_meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

  const manifest = {
    _note: '由 extract_to_blueprint.js 从现有卡无损反解生成；增删条目时同步更新此总账本。',
    strictCheck: true,
    characters: {
      female: buckets.female.map(x => cleanName(x.rawEntry.comment)),
      male: buckets.male.map(x => cleanName(x.rawEntry.comment)),
      other: buckets.other.map(x => cleanName(x.rawEntry.comment)),
    },
    settings: buckets.settings.map(x => cleanName(x.rawEntry.comment)),
    locations: buckets.locations.map(x => cleanName(x.rawEntry.comment)),
    timelines: buckets.timelines.map(x => cleanName(x.rawEntry.comment)),
  };
  fs.writeFileSync(path.join(bpDir, '00_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const sysObj = {
    coreRules: buckets.coreRules,
    easterEggs: buckets.easterEggs,
    visualPropsEngine: buckets.visualPropsEngine,
    rawSystemEntries: buckets.rawSystemEntries,
  };
  fs.writeFileSync(path.join(bpDir, '01_system.json'), JSON.stringify(sysObj, null, 2) + '\n', 'utf8');

  const sN = writeShards(path.join(bpDir, '02_settings'), 'settings', buckets.settings, shardSize);
  const lN = writeShards(path.join(bpDir, '03_locations'), 'locations', buckets.locations, shardSize);
  const tN = writeShards(path.join(bpDir, '04_timelines'), 'timelines', buckets.timelines, Math.min(shardSize, 3));
  const fN = writeShards(path.join(bpDir, '05_characters'), 'female', buckets.female, shardSize);
  const mN = writeShards(path.join(bpDir, '05_characters'), 'male', buckets.male, shardSize);
  const oN = writeShards(path.join(bpDir, '05_characters'), 'other', buckets.other, shardSize);

  console.log(`✅ 无损反解完成: ${bpDir}`);
  console.log(`   原卡: ${cardName} (${entries.length}条)`);
  console.log(`   分片数: settings=${sN}(${buckets.settings.length}条), locations=${lN}(${buckets.locations.length}处), timelines=${tN}(${buckets.timelines.length}卷)`);
  console.log(`   角色片: female=${fN}(${buckets.female.length}人), male=${mN}(${buckets.male.length}人), other=${oN}(${buckets.other.length}人)`);
}

main();
