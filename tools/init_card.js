#!/usr/bin/env node
'use strict';

/**
 * 咩咩大世界角色卡 · 蓝图初始化器 (tools/init_card.js)
 * 用法：node tools/init_card.js "<作品名>" [--dir "<输出目录>"] [--work "<原作名>"] [--author "<作者>"] [--dlc] [--force]
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_REPO_ROOT = process.env.MIEMIE_REPO_DIR || path.resolve(process.cwd(), '各IP版本库');

function parseArgs(argv) {
  const opts = { ip: '', dir: '', author: '', work: '', isDLC: false, force: false };
  const positional = [];
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir') opts.dir = argv[++i] || '';
    else if (a === '--author') opts.author = argv[++i] || '';
    else if (a === '--work') opts.work = argv[++i] || '';
    else if (a === '--dlc') opts.isDLC = true;
    else if (a === '--force') opts.force = true;
    else positional.push(a);
  }
  opts.ip = positional[0] || '';
  return opts;
}

function writeJsonIfNeeded(filePath, obj, force) {
  if (!force && fs.existsSync(filePath)) {
    console.log(`  [保留已有] ${filePath}`);
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  console.log(`  [已生成]   ${filePath}`);
}

function main() {
  const opts = parseArgs(process.argv);
  if (!opts.ip) {
    console.error('用法: node tools/init_card.js "<作品名>" [--dir "<输出目录>"] [--work "<原作名>"] [--author "<作者>"] [--dlc] [--force]');
    process.exit(1);
  }

  const baseDir = opts.dir ? path.resolve(opts.dir) : path.join(DEFAULT_REPO_ROOT, opts.ip);
  const bpDir = path.join(baseDir, 'blueprint');
  const workTitle = opts.work || opts.ip;
  const authorText = opts.author ? ` ${opts.author}` : '';
  const cardName = `${opts.ip} - 沙盒`;
  const worldBookName = `${cardName} v1.0`;
  const locGroup = `${opts.ip.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_').toLowerCase()}_active_location`;

  for (const sub of ['02_settings', '03_locations', '04_timelines', '05_characters']) {
    fs.mkdirSync(path.join(bpDir, sub), { recursive: true });
  }

  writeJsonIfNeeded(
    path.join(bpDir, '00_meta.json'),
    {
      ipFolderName: opts.ip,
      cardName,
      description: `${opts.ip}同人卡-原作《${workTitle}》${authorText}`.trim(),
      worldBookName,
      oldWorldBookNames: [],
      isDLC: opts.isDLC,
      coverPngPath: path.join(baseDir, 'cover.png').replace(/\\/g, '/'),
      locationGroup: locGroup,
      locationFieldPattern: '(?:当前)?(?:战地)?(?:位置|坐标|地界|地盘方位|街区|方位)',
      locationTestLabel: '📍当前位置',
      creatorNotes: '',
      postHistoryInstructions: '',
      firstMes: opts.isDLC
        ? ''
        : `<opening>\n（说明:正常开场-随机设定）\n（时间:以已启用的【时间线】条目为锚点；未启用时随机）\n\n输入[随机开始]开始故事。\n\n<!--\n[Location Pool] (随机抽取其一):\n1. **待填地点1**: [概率 60%] 待填感官细节。难度: ⭐\n2. **待填地点2**: [概率 40%] 待填感官细节。难度: ⭐⭐\n[Identity Pool] (随机抽取其一):\n1. **待填身份1**\n2. **待填身份2**\n[作品处境 Pool] (随机抽取其一):\n1. **低卷入**: [概率 80%] 待填日常处境\n2. **一般卷入**: [概率 15%] 待填冲突处境\n3. **稀有卷入**: [概率 5%] 待填核心事件边缘\n[Spawn Roulette]\n1. 描写开场画面：待填两种身份×地点组合画面。\n2. 感官：结合该地点的气味、触觉、光线与声音。\n3. 时代校验：待填本作年代允许与禁止项。\n4. 禁止当场触发：待填开场禁令。\n-->\n</opening>`,
      alternateGreetings: [],
      wenfengFileName: `可选文风_${opts.ip}.md`,
      wenfengMdContent: `{{addvar::wenfeng::\n## 行文禁令\n- 禁用极端词汇：极度、极其、病态等。\n- 禁用兽化形容：雌兽、小兽、幼兽等。\n- 禁用桥段：体液标记、气味覆盖、染上我的颜色、打上我的烙印、刻进灵魂、不是……而是。\n- 禁用比喻：水体与弧度比喻（心湖、涟漪、波澜、巨浪、惊涛骇浪、溺水之人、浮木、沉入谷底）。\n- 感官要求：严禁“他看到/听到/闻到/感觉到”，五感必须写外界物理信息的主动传入。\n- 数值要求：严禁理科测绘式精确数值，替换为文学体感词汇。\n## 写作文风\n- 贴合《${workTitle}》原典叙事质感与节奏。\n***}}`,
    },
    opts.force
  );

  writeJsonIfNeeded(
    path.join(bpDir, '00_manifest.json'),
    {
      _note: '先锁真名单再动笔！严禁凑数造人或跨IP串人。正式编译会强校验下列名单 100% 写齐且无未登记的编造角色。',
      sources: [{ id: 'S001', title: '官方百科/原著一手来源（请替换为真实 URL 或本地原著路径）', ref: '' }],
      strictCheck: true,
      minCharLength: 500,
      minSettingLength: 160,
      minLocationLength: 160,
      minTimelineLength: 850,
      minTimelineNodes: 9,
      characters: { female: [], male: [], other: [] },
      settings: [],
      locations: [],
      timelines: [],
    },
    opts.force
  );

  writeJsonIfNeeded(
    path.join(bpDir, '01_system.json'),
    {
      _note: 'DLC 卡请设 isDLC:true；主卡填写核心规则(>=8行有效三列替换表)、彩蛋池(>=8条)、视觉道具引擎、状态栏(6-11字段均带规则注释)与可选6段战斗思维链。',
      coreRules: [
        {
          comment: `核心规则:${opts.ip}世界观与叙事规范`,
          tagTitle: `${opts.ip}世界观校验`,
          sections: [
            { title: '世界观与物理边界', body: '- 严禁违背原作力量体系与时代背景的现代网游/修仙词汇。\n- 严禁无代价免伤与主角中心化附庸描写。' },
          ],
          replacements: [
            ['血条/HP', '肉体创伤与失血状态', '避免数值化血量'],
            ['蓝条/MP', '体能与核心资源消耗', '按原作能量体系表述'],
            ['升级/经验值', '技艺磨砺与实战沉淀', '杜绝等级与EXP'],
            ['技能冷却/CD', '招式硬直与换气蓄力', '按物理动作间隙描写'],
            ['储物背包', '随身行囊与衣物暗袋', '按物理载具收纳'],
            ['好感度条', '信任与戒备的细微变化', '通过神态言行呈现'],
            ['攻略路线', '人际交集与各自抉择', '杜绝游戏系统话术'],
            ['复活币/回档', '不可逆的伤亡代价', '保留真实生死重量'],
            ['回血丹/红药', '绷带止血与常规医治', '贴合世界观医疗逻辑'],
            ['系统面板', '目视观察与情报记录', '保持沉浸世界观'],
          ],
        },
      ],
      easterEggs: { comment: '核心规则:开放性话题池', items: [] },
      visualPropsEngine: { comment: '输出规则:视觉道具与分镜特效引擎', body: '' },
      statusFields: [],
      combatDriverBody: null,
      majorMemoryHint: '(记录改变故事走向的重大事件)',
      dailyMemoryHint: '【xx年x月x日】:xxxx (例子，自行替换)',
      userBgHint: '',
    },
    opts.force
  );

  writeJsonIfNeeded(path.join(bpDir, '02_settings', '01_core.json'), [], opts.force);
  writeJsonIfNeeded(path.join(bpDir, '03_locations', '01_main.json'), [], opts.force);
  writeJsonIfNeeded(path.join(bpDir, '04_timelines', '01_main.json'), [], opts.force);
  writeJsonIfNeeded(path.join(bpDir, '05_characters', 'female_01.json'), [], opts.force);
  writeJsonIfNeeded(path.join(bpDir, '05_characters', 'male_01.json'), [], opts.force);

  console.log(`\n✅ 蓝图初始化完成: ${bpDir}`);
}

main();
