// Pure ES module shared by Node & Browser for MVU diagnostics & static code audit.
import { collectFlatLeaves, normalizeBlueprint, prefixedKey } from './mvu-generator.mjs';

export const SYMPTOM_QUESTIONS = {
  updateBlock: {
    label: '1. 楼层正文里的 <UpdateVariable> 变量更新块是什么情况？',
    options: [
      { value: 'ok', label: '正常输出且完整（有 <Analysis> 和 <JSONPatch>）' },
      { value: 'truncated', label: '思考完了但结尾少了 </JSONPatch> 或 </UpdateVariable>' },
      { value: 'leaked', label: '大段代码直接外漏在正文里，没折叠也没隐藏' },
      { value: 'double', label: '正文里冒出了两个变量更新块' },
      { value: 'missing', label: '压根没有输出变量更新块' },
      { value: 'xml_leak', label: '吐出一堆纯文字 XML 状态栏或“！？区区模型？！”' },
    ],
  },
  varManager: {
    label: '2. 打开「魔棒 → 变量管理器 → 当前消息楼层」，里面有录进数据吗？',
    options: [
      { value: 'has_data', label: '有数据，数值也对' },
      { value: 'empty_or_stale', label: '空空如也 / 停在初始值 / 缺了某整块对象' },
      { value: 'not_checked', label: '还没看 / 不确定' },
    ],
  },
  statusBar: {
    label: '3. 楼层底部的状态栏长什么样？',
    options: [
      { value: 'ok', label: '正常显示' },
      { value: 'empty_frame', label: '只有一个空壳/白框，里面没数字或全空白' },
      { value: 'missing', label: '连框都没有，完全不显示状态栏' },
      { value: 'double', label: '同时出现了两个状态栏' },
    ],
  },
  logState: {
    label: '4. MVU 日志查看器有没有报错？',
    options: [
      { value: 'none', label: '没报错 / 没看' },
      { value: 'no_tag_or_invalid', label: '爆红：找不到标签 / 其内更新指令无效' },
      { value: 'meow', label: '模型回复“喵，收到了喵”然后啥都不干' },
      { value: 'channel_err', label: '429 / 撞甲空回 / 没额度 / 超时' },
      { value: 'non_ext', label: 'insert/add 报 non-extension 或刷屏大量 set 细分步骤' },
    ],
  },
};

export function diagnoseSymptoms(input = {}) {
  const {
    updateBlock = 'ok',
    varManager = 'not_checked',
    statusBar = 'ok',
    logState = 'none',
  } = input;

  const cards = [];

  // Rule 1: Update block OK + VarManager empty/stale -> Zod vs AI contradiction
  if (updateBlock === 'ok' && varManager === 'empty_or_stale') {
    cards.push({
      severity: 'high',
      title: '核心病因：Zod Schema 与 AI 变量更新块矛盾（单错连坐拒收）',
      rootCause:
        'AI 虽然输出了变量块，但路径拼错、类型不符（如往 z.number() 填了“未知”），导致 Zod 校验把整条甚至整个父对象拒收了。',
      steps: [
        '核对变量更新块中的 path 是否与 Zod 键名一字不差，把 valid_paths 白名单塞进 [mvu_update]变量输出格式。',
        '加固 Zod：全部改为 z.coerce.string()/z.coerce.number() + .catch(默认值) + .prefault(默认值)，动态对象包 parseStr(...)。',
        '把下面代码体检器里的结果修好后，点击 MVU 的「重试额外模型解析」。',
      ],
    });
  }

  // Rule 2: VarManager has data + StatusBar empty frame -> Path mismatch OR CDN outage
  if (varManager === 'has_data' && statusBar === 'empty_frame') {
    cards.push({
      severity: 'high',
      title: '核心病因：状态栏动态 DOM 路径不匹配，或 jsDelivr CDN 抽风',
      rootCause:
        '后端变量管理器里其实已经录进了数据！说明写入没问题，卡在前端读取这一步：要么状态栏代码读的 stat_data 路径和 Zod 名字对不上，要么远程拉取 MVU bundle.js 的 CDN 挂了。',
      steps: [
        '优先测试 CDN：在「酒馆助手 → 角色脚本」把 testingcf.jsdelivr.net 替换为 fastly.jsdelivr.net，并清理浏览器缓存刷新。',
        '如果换完 CDN 仍有部分空值，核对状态栏代码里的 stat["xxx"]["yyy"] 键名，必须与 Zod 顶层和子层 key 一字不差。',
        '禁止在状态栏写死静态 DOM，确保通过 window.parent.Mvu.getMvuData 或 window.parent.getAllVariables() 读取 .stat_data。',
      ],
    });
  }

  // Rule 3: Status bar completely missing
  if (statusBar === 'missing') {
    cards.push({
      severity: 'high',
      title: '状态栏完全消失（连框都没有）',
      rootCause: '通常是酒馆助手角色脚本未开启、局部正则「MVU状态栏」被禁用，或随 AI 输出掉格式把 <StatusPlaceHolderImpl/> 吞进了变量块里。',
      steps: [
        '检查「酒馆助手 → 角色脚本」里的 MVU 与 ZOD 两个脚本是否都已勾选启用。',
        '检查角色局部正则里的「MVU状态栏」是否开启、正则是否为 <StatusPlaceHolderImpl/>、替换代码首尾是否有三个反引号 ```html ... ```。',
        '如果是随 AI 模式掉格式，强烈建议切到「额外模型解析」。',
      ],
    });
  }

  // Rule 4: Double status bar / double update block
  if (statusBar === 'double' || updateBlock === 'double') {
    cards.push({
      severity: 'high',
      title: '双重渲染 / 双重变量块冲突',
      rootCause: '酒馆助手与小白 X 前端渲染重复开启；或在「额外模型解析」模式下仍开着预设的变量提醒或 [mvu_update]变量输出格式强调。',
      steps: [
        '若出现两个状态栏：关闭酒馆助手或小白 X 其中一个的前端渲染开关。',
        '若出现两个变量块：在额外模型模式下，关闭世界书中的「[mvu_update]变量输出格式强调」，并检查预设里是否开了额外的变量提醒条目。',
      ],
    });
  }

  // Rule 5: Truncated </JSONPatch>
  if (updateBlock === 'truncated') {
    cards.push({
      severity: 'high',
      title: '标签未闭合 / 结尾漏掉 </JSONPatch>',
      rootCause: 'MVU 最大回复 token 太小（默认 4096 对大卡根本不够用）导致输出截断，或随 AI 模式被流式打断。',
      steps: [
        '立刻打开 MVU 变量框架插件设置，将「最大回复 token」至少拉到 10000 以上（建议直接拉满 65535）。',
        '检查 [mvu_update]变量输出格式 的 rule 里是否明确强调必须闭合 </JSONPatch> 与 </UpdateVariable>。',
        '若当前是随 AI 输出，改用「额外模型解析」可大幅减少中途截断。',
      ],
    });
  }

  // Rule 6: Leaked update block in chat
  if (updateBlock === 'leaked') {
    cards.push({
      severity: 'high',
      title: '变量块大段外漏到正文',
      rootCause: '局部正则没开，或者被全局正则/预设正则冲突干碎了。',
      steps: [
        '先确认角色局部正则全部已启用（尤其是 [不发送]去除变量更新 与两条美化正则）。',
        '排查并关闭可能干扰 <UpdateVariable> 标签的全局/预设正则。',
        '可在「正则与进阶工坊」勾选「防全局正则冲突兜底模式」，将匹配正则换为 /<(update(?:variable)?)>([\\s\\S]*?)<\\/\\1>/gi。',
      ],
    });
  }

  // Rule 7: XML or prompt leak
  if (updateBlock === 'xml_leak') {
    cards.push({
      severity: 'medium',
      title: 'XML 状态栏串台 / 模型复读提示词原文',
      rootCause: '① 同时开启了 MVU 和旧 XML 状态栏条目；② 模型抽风把世界书/破限原文当正文吐了出来。',
      steps: [
        '若吐出的是纯文字 XML 状态栏：打开卡内小助手在 XML 和 MVU 间切一下，切回纯 MVU，或手动关闭旧 XML 世界书条目。',
        '若吐出的是“！？区区模型？！”等提示词原文：非 MVU 故障，点消息右上角小铅笔删掉漏出部分并重新生成即可。',
      ],
    });
  }

  // Rule 8: Missing update block
  if (updateBlock === 'missing') {
    cards.push({
      severity: 'high',
      title: 'AI 完全没有输出变量更新块',
      rootCause: '随 AI 模式下未开「格式强调」，或额外模型模式下 API/自动请求未生效、世界书条目被禁。',
      steps: [
        '确认世界书中的「[mvu_update]变量输出格式」与「[mvu_update]变量更新规则」处于开启状态。',
        '若是「随 AI 输出」：务必开启「[mvu_update]变量输出格式强调」。',
        '若是「额外模型解析」：确认 MVU 插件中勾选了「自动请求」，且 API 地址、密钥、模型名正确，点击「重试额外模型解析」查看日志。',
      ],
    });
  }

  // Rule 9: Log errors
  if (logState === 'meow') {
    cards.push({
      severity: 'high',
      title: '小猫内置破限触发空转（“喵，收到了喵”）',
      rootCause: '当前模型不吃 MVU 默认的内置破限，导致只礼貌回复不输出变量指令。',
      steps: [
        '进入 MVU 变量框架插件设置 → 请求内容 → 破限方案，从「使用内置破限」切换为「使用当前预设破限」。',
        '切完后点击「重试额外模型解析」。',
      ],
    });
  }
  if (logState === 'no_tag_or_invalid') {
    cards.push({
      severity: 'high',
      title: '日志爆红：找不到标签 / 更新指令无效',
      rootCause: '模型智力/注意力掉线已读乱回，或世界书 [mvu_update]/[mvu_plot] 前缀未隔离，导致无关大段剧情条目混喂给变量 AI。',
      steps: [
        '先点「重试额外模型解析」；如果反复失败，检查变量模型选型（优先豆包 2.0 Pro / GLM / MiniMax 3 / Gemini 2.5 Pro / Claude，避开旧 Flash）。',
        '检查世界书：正文专用条目加 [mvu_plot] 前缀，变量专用条目加 [mvu_update] 前缀，防止给变量 AI 喂脏上下文。',
        '将 <Analysis> 从“80 词英文”改为“200~400 字简体中文逐条诘问”，并加上 valid_paths 白名单。',
      ],
    });
  }
  if (logState === 'channel_err') {
    cards.push({
      severity: 'medium',
      title: '渠道型报错（429 / 撞甲空回 / 无额度）',
      rootCause: 'API 中转/上游限流、触发安全审核空回或假流式不兼容。',
      steps: [
        '如果是假流式反代，务必在 MVU 设置里勾选「兼容假流式」。',
        '核对 API 余额、并发限制与端点 URL（火山方舟按量用 /api/v3/chat/completions，Coding Plan 用 /api/coding）。',
        '把请求方式设为「依次请求，失败后重试」，适当等待后点「重试额外模型解析」。',
      ],
    });
  }
  if (logState === 'non_ext') {
    cards.push({
      severity: 'medium',
      title: '浏览器环境异常（non-extension / 狂刷 set 细分步骤）',
      rootCause: '浏览器扩展/缓存或运行环境异常触发了底层 patch 异常。',
      steps: [
        '彻底清除浏览器站点缓存并强制刷新（Ctrl+F5）。',
        '若依旧复现，更换一个干净的 Chromium/Edge/Firefox 浏览器测试。',
      ],
    });
  }

  if (cards.length === 0) {
    cards.push({
      severity: 'info',
      title: '当前勾选的现象未命中典型故障',
      rootCause: '如果你遇到了更具体的报错，建议把 Zod 脚本或 AI 输出的 <UpdateVariable> 原文贴到下方「代码/日志自动体检器」做逐行扫描。',
      steps: [
        '顺手确认一下：魔棒 → 变量管理器 → 当前消息楼层里的数据是否和你想的一样。',
        '确认 MVU 插件的「最大回复 token」已拉到 10000+（推荐 65535）。',
      ],
    });
  }

  return cards;
}

export function auditZodCode(code = '') {
  const text = String(code || '');
  const issues = [];
  if (!text.trim()) return issues;

  if (!/registerMvuSchema/.test(text)) {
    issues.push({
      severity: 'error',
      code: 'ZOD_NO_REGISTER',
      message: '未检测到 registerMvuSchema(...) 调用，MVU 不会启用你的 Zod 校验脚本。',
      fix: '开头引入 import { registerMvuSchema } from ...，并在末尾调用 $(() => { registerMvuSchema(Schema); });',
    });
  }

  const bareNum = text.match(/(?<!coerce\.)z\.number\s*\(/g);
  if (bareNum && bareNum.length > 0) {
    issues.push({
      severity: 'warn',
      code: 'ZOD_BARE_NUMBER',
      message: `发现 ${bareNum.length} 处裸写 z.number()，一旦 AI 传入字符串数字（如 "80"）或 "未知"，会导致整块父对象校验失败丢失！`,
      fix: '改为 z.coerce.number().catch(默认值).transform(v => _.clamp(v, 最小, 最大)).prefault(默认值)。',
    });
  }

  const bareStr = text.match(/(?<!coerce\.)z\.string\s*\(/g);
  // Ignore z.string().describe(...) inside z.record key declarations
  const recordKeyStrings = text.match(/z\.record\s*\(\s*z\.string\s*\(/g) || [];
  const bareStrCount = (bareStr ? bareStr.length : 0) - recordKeyStrings.length;
  if (bareStrCount > 0) {
    issues.push({
      severity: 'warn',
      code: 'ZOD_BARE_STRING',
      message: `发现约 ${bareStrCount} 处裸写 z.string()，如果 AI 把年龄/序号填成纯数字（如 18）或 null 会直接报错拒收。`,
      fix: '改为 z.coerce.string().nullable().optional().transform(v => v ?? "默认值").catch("默认值").prefault("默认值")。',
    });
  }

  if (/z\.object\s*\(/.test(text) && !/\.prefault\s*\(/.test(text)) {
    issues.push({
      severity: 'warn',
      code: 'ZOD_NO_PREFAULT',
      message: '未检测到 .prefault(...) 兜底默认值，字段缺失时容易引发整条校验失败。',
      fix: '给每个基础字段和嵌套 z.object(...) 加上 .prefault(...)。',
    });
  }

  if (/z\.record\s*\(/.test(text) && !/parseStr|z\.preprocess/.test(text)) {
    issues.push({
      severity: 'info',
      code: 'ZOD_RECORD_NO_PARSESTR',
      message: '使用了 z.record(...) 但没有字符串 JSON 容错（parseStr / z.preprocess），部分模型会把对象写成 JSON 字符串导致写入失败。',
      fix: '参考积木工坊生成的 parseStr(z.record(...)) 包装器兜底。',
    });
  }

  if (/\{\{\s*user\s*\}\}/i.test(text)) {
    issues.push({
      severity: 'error',
      code: 'ZOD_USER_MACRO_KEY',
      message: '检测到 {{user}} 宏出现在 Zod 脚本里！千万不要用动态宏做键名。',
      fix: '使用固定稳定键名如 "主角" 或 "玩家"。',
    });
  }

  if (issues.length === 0) {
    issues.push({
      severity: 'ok',
      code: 'ZOD_OK',
      message: 'Zod 静态体检通过：已具备 registerMvuSchema、coerce 容错与 prefault 兜底。',
      fix: '',
    });
  }
  return issues;
}

export function auditOutputFormat(text = '') {
  const src = String(text || '');
  const issues = [];
  if (!src.trim()) return issues;

  if (/no more than\s+([1-9]\d|1[0-4]\d)\s+words/i.test(src) || /IN ENGLISH,\s*no more than 80 words/i.test(src)) {
    issues.push({
      severity: 'error',
      code: 'FMT_80_WORDS',
      message: '检测到坑人的旧模板限制（80 词英文 <Analysis>）！这会严重卡死变量 AI 的思考，导致大量漏更新。',
      fix: '改为简体中文（200~400 字）逐条诘问清单，例如 $(简体中文 限250字 逐条诘问)。',
    });
  }

  if (!/valid_paths/i.test(src)) {
    issues.push({
      severity: 'warn',
      code: 'FMT_NO_VALID_PATHS',
      message: '未检测到 valid_paths 合法路径白名单，当前模型很容易自己编造不存在的路径导致录不进去。',
      fix: '在 rule: 下方加入 valid_paths: |- 并列出 Zod 的全部合法路径。',
    });
  }

  if (!/<Analysis>/i.test(src)) {
    issues.push({
      severity: 'warn',
      code: 'FMT_NO_ANALYSIS',
      message: '未检测到 <Analysis> 思考区，模型缺少逐项检查思维链，漏更率会大幅上升。',
      fix: '在 <JSONPatch> 前加入带逐条诘问的 <Analysis>...</Analysis>。',
    });
  }

  if (!/<\/JSONPatch>/i.test(src) || !/<\/UpdateVariable>/i.test(src)) {
    issues.push({
      severity: 'error',
      code: 'FMT_UNCLOSED',
      message: '输出格式模板本身缺少 </JSONPatch> 或 </UpdateVariable> 示例闭合标签。',
      fix: '补全闭合标签，并在 rule 里强调必须完整闭合。',
    });
  }

  if (issues.length === 0) {
    issues.push({
      severity: 'ok',
      code: 'FMT_OK',
      message: '输出格式体检通过：包含 valid_paths、宽裕的 <Analysis> 思维链与完整闭合标签。',
      fix: '',
    });
  }
  return issues;
}

export function auditUpdateBlock(rawText = '', blueprint = null) {
  const text = String(rawText || '');
  const issues = [];
  if (!text.trim()) return issues;

  const hasOpenUV = /<UpdateVariable>/i.test(text);
  const hasCloseUV = /<\/UpdateVariable>/i.test(text);
  const hasOpenJP = /<JSONPatch>/i.test(text);
  const hasCloseJP = /<\/JSONPatch>/i.test(text);

  if (hasOpenUV && !hasCloseUV) {
    issues.push({
      severity: 'error',
      code: 'BLOCK_UNCLOSED_UV',
      message: '检测到 <UpdateVariable> 未闭合！多半是最大回复 token 太小被截断。',
      fix: '将 MVU 最大回复 token 拉到 10000+（推荐 65535），或切换为额外模型解析。',
    });
  }
  if (hasOpenJP && !hasCloseJP) {
    issues.push({
      severity: 'error',
      code: 'BLOCK_UNCLOSED_JP',
      message: '检测到 <JSONPatch> 缺少结尾 </JSONPatch> 标签！MVU 将无法解析本轮更新。',
      fix: '拉高 MVU 最大回复 token 至 65535，并在输出格式里强调必须闭合 </JSONPatch>。',
    });
  }

  let jsonText = '';
  const jpMatch = text.match(/<JSONPatch>([\s\S]*?)(?:<\/JSONPatch>|$)/i);
  if (jpMatch) {
    jsonText = jpMatch[1].trim();
  } else if (text.trim().startsWith('[')) {
    jsonText = text.trim();
  } else {
    issues.push({
      severity: 'error',
      code: 'BLOCK_NO_JSONPATCH',
      message: '未在输入中找到 <JSONPatch> 标签或 JSON 数组。',
      fix: '确认贴入的是完整的 <UpdateVariable>...</UpdateVariable> 或 <JSONPatch>[...]</JSONPatch> 内容。',
    });
    return issues;
  }

  // Strip optional markdown code fences inside JSONPatch
  jsonText = jsonText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  let ops;
  try {
    ops = JSON.parse(jsonText);
  } catch (err) {
    issues.push({
      severity: 'error',
      code: 'BLOCK_INVALID_JSON',
      message: `JSONPatch 语法损坏，无法解析：${err.message}`,
      fix: '检查是否多了尾逗号、少了引号/中括号，或因 token 截断少了一半；在酒馆中点「重试额外模型解析」。',
    });
    return issues;
  }

  if (!Array.isArray(ops)) {
    issues.push({
      severity: 'error',
      code: 'BLOCK_NOT_ARRAY',
      message: 'JSONPatch 顶层必须是 JSON 数组 [...]，当前不是数组。',
      fix: '确保每条指令对象包在 [ ... ] 数组中。',
    });
    return issues;
  }

  const allowedOps = new Set(['replace', 'delta', 'insert', 'remove', 'move', 'add']);

  // Build path lookup from blueprint if supplied
  let knownPrimitives = null;
  let knownCollections = null;
  if (blueprint) {
    const bp = normalizeBlueprint(blueprint);
    const leaves = collectFlatLeaves(bp.blocks);
    knownPrimitives = new Map();
    knownCollections = new Map();
    for (const l of leaves) {
      if (l.isCollection) {
        knownCollections.set(l.slashPath, l.block);
      } else {
        knownPrimitives.set(l.slashPath, l.block);
      }
    }
  }

  ops.forEach((op, idx) => {
    const tag = `第 ${idx + 1} 条指令`;
    if (!op || typeof op !== 'object') {
      issues.push({ severity: 'error', code: 'OP_NOT_OBJ', message: `${tag} 不是合法对象。`, fix: '每项应为 { "op": "...", "path": "/..." }。' });
      return;
    }
    if (!allowedOps.has(op.op)) {
      issues.push({
        severity: 'error',
        code: 'OP_UNKNOWN',
        message: `${tag} 的 op="${op.op}" 不受 MVU 支持（应为 replace / delta / insert / remove / move）。`,
        fix: '检查是否写错动词（如 set / update / delete），需改为 MVU 规定动词。',
      });
    }
    if (op.op === 'add') {
      issues.push({
        severity: 'warn',
        code: 'OP_ADD_LEGACY',
        message: `${tag} 使用了 op="add"，MVU JSONPatch 推荐使用 "insert"（在部分浏览器下 add 易出 non-extension 报错）。`,
        fix: '将 "add" 改为 "insert"。',
      });
    }
    const p = op.op === 'move' ? op.to : op.path;
    if (typeof p !== 'string' || !p.startsWith('/')) {
      issues.push({
        severity: 'error',
        code: 'OP_BAD_PATH',
        message: `${tag} 的路径 "${p}" 必须是以 "/" 开头的字符串。`,
        fix: '改为类似 "/主角/状态值/血量" 的斜杠路径。',
      });
      return;
    }

    const segs = p.split('/').slice(1);
    if (segs.some((s) => s.startsWith('_'))) {
      issues.push({
        severity: 'error',
        code: 'OP_WRITE_READONLY',
        message: `${tag} 试图修改只读路径 "${p}"（含 "_" 前缀），会被 MVU 忽略或拒收。`,
        fix: '只读字段禁止 AI 修改，应从更新指令中删除。',
      });
    }

    if (op.op === 'delta' && typeof op.value !== 'number') {
      issues.push({
        severity: 'error',
        code: 'OP_DELTA_NON_NUM',
        message: `${tag} 使用了 delta 但 value=${JSON.stringify(op.value)} 不是数字。`,
        fix: 'delta 的 value 必须是正数或负数（如 -10 或 5），不要加引号或 "+" 号字符串。',
      });
    }

    if (knownPrimitives && knownCollections) {
      if (knownPrimitives.has(p)) {
        const blk = knownPrimitives.get(p);
        if (blk.kind === 'number' && op.op === 'replace' && typeof op.value !== 'number' && !Number.isFinite(Number(op.value))) {
          issues.push({
            severity: 'warn',
            code: 'OP_TYPE_MISMATCH',
            message: `${tag} 向数值积木 "${p}" 写入了非数字值 ${JSON.stringify(op.value)}（靠强健 Zod 可兜底，但建议约束规则）。`,
            fix: '确认该字段应传纯数字。',
          });
        }
        if (blk.kind === 'enum' && op.op === 'replace' && !(blk.options || []).includes(String(op.value))) {
          issues.push({
            severity: 'warn',
            code: 'OP_ENUM_MISMATCH',
            message: `${tag} 向枚举积木 "${p}" 写入了选项外的值 ${JSON.stringify(op.value)}（允许：${(blk.options || []).join(' / ')}）。`,
            fix: '改为合法枚举值之一，或去积木板补充该选项。',
          });
        }
      } else {
        // Check if path targets inside a known collection (/collection/itemKey or /collection/itemKey/subField)
        let matchedCol = null;
        for (const [colPath, colBlk] of knownCollections.entries()) {
          if (p === colPath || p.startsWith(colPath + '/')) {
            matchedCol = { colPath, colBlk };
            break;
          }
        }
        if (!matchedCol) {
          issues.push({
            severity: 'error',
            code: 'OP_HALLUCINATED_PATH',
            message: `${tag} 的路径 "${p}" 不在当前积木板的 valid_paths 中！AI 自己编造了路径。`,
            fix: '检查拼写是否与积木名一字不差，并确认输出格式里已放上本工坊生成的 valid_paths。',
          });
        } else if (matchedCol.colBlk.kind === 'preaudit' && op.op === 'insert') {
          issues.push({
            severity: 'warn',
            code: 'OP_PREAUDIT_AI_INSERT',
            message: `${tag} 试图由 AI 向预审核队列 "${matchedCol.colPath}" 执行 insert，预审核队列应仅由前端写入、AI 只负责审核后 remove。`,
            fix: 'AI 审核通过应 insert 到目标正式表，并对预审核队列执行 remove。',
          });
        } else if (matchedCol.colBlk.kind === 'record' && p === matchedCol.colPath && op.op === 'replace') {
          issues.push({
            severity: 'warn',
            code: 'OP_FULL_RECORD_REPLACE',
            message: `${tag} 正在整包 replace 动态列表 "${p}"，很容易把原有物品/NPC 覆盖丢掉！`,
            fix: '改为针对单个键执行 insert / remove 或单字段 replace（如 "' + p + '/某名称/数量"）。',
          });
        }
      }
    }
  });

  if (issues.length === 0) {
    issues.push({
      severity: 'ok',
      code: 'BLOCK_OK',
      message: `变量更新块体检通过！共检查 ${ops.length} 条 JSONPatch 指令，标签闭合、语法与路径全部合法。`,
      fix: '',
    });
  }
  return issues;
}
