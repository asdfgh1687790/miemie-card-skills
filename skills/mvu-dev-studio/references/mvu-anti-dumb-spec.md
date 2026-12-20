# 后哈基米时代 MVU + 进阶 EJS 实战开发规范

本文整理自类脑社区实战教程《后哈基米时代のMVU+EJS的完全奶龙教程与问题排查》，针对当前模型容易出现漏更新、编路径、类型漂移、结尾截断等问题，给出一套可直接落地的工程化标准。

---

## 一、MVU 角色卡的 5 大核心组件

### 1. 酒馆助手 → 角色脚本（2 个必备）

1. **MVU 框架加载脚本**（固定）：
   ```js
   import 'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';
   ```
   > **CDN 备用切换**：遇到状态栏只有空框但变量管理器有数据时，优先排查 jsDelivr CDN，改为：
   > ```js
   > import 'https://fastly.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';
   > ```

2. **Zod Schema 注册脚本**（变量后端结构定义与校验网关）：
   ```js
   import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';
   ```
   导出 `Schema` 并在页面就绪时注册：
   ```js
   $(() => {
     registerMvuSchema(Schema);
   });
   ```

### 2. 世界书条目（5 类分工）

MVU 的核心理念是**正文 AI** 与 **额外变量 AI** 分工，靠条目前缀隔离：

| 条目名称 / 前缀 | 开关状态 | 插入位置参考 | 谁能看到 | 说明 |
|---|---|---|---|---|
| `[initvar]变量初始化勿开` | **常年关闭** | 角色定义前（任意） | 仅 MVU 初始化读取 | 进新聊天时写入初值，不作为普通提示词发给 AI |
| `变量列表` | **常驻开启** | `@D 0` | 正文 AI & 变量 AI | 固定内容：`<status_current_variables>\n{{format_message_variable::stat_data}}\n</status_current_variables>` |
| `[mvu_update]变量更新规则` | **常驻开启** | `@D 0` | 额外模型解析时**仅变量 AI** | 随 AI 模式下前缀失效（正文 AI 也会收到） |
| `[mvu_update]变量输出格式` | **常驻开启** | `@D 0` | 额外模型解析时**仅变量 AI** | 含 `rule` + `valid_paths` + 改造后的 `<Analysis>` + `<JSONPatch>` 模板 |
| `[mvu_update]变量输出格式强调` | **额外模型关 / 随 AI 开** | `@D 0` | 随 AI 时正文 AI | 提醒回复末尾必须带 `<UpdateVariable>...</UpdateVariable>`；额外模型下开启可能误漏给正文 AI |
| `[mvu_plot]...` | 按剧情开启 | 按需 | 额外模型解析时**仅正文 AI** | 给正文看、不给变量 AI 看的设定，省 token 防干扰 |

### 3. 魔棒 → 变量管理器（后端数据真相源）
- 数据存储在每一层消息楼层的 `stat_data` 下，随楼层回退自动回滚。
- 一切问题先查变量管理器：确认数据是否落盘，立刻分清是**写入侧问题（AI/Zod）**还是**显示侧问题（状态栏/CDN）**。

### 4. 角色局部正则（4 + 1 套标准配置）

| 序号 | 名称 | 作用范围 | 表层替换 | 查找正则 | 替换为 / 关键注意 |
|---|---|---|---|---|---|
| 1 | `[不发送]去除变量更新` | AI 输出 | **仅影响后端提示词**（若不需要美化显示可再勾“仅影响显示”） | `/<(update(?:variable)?)>(?:(?!.*<\/\1>)(?:(?!<\1>).)*$\|(?:(?!<\1>).)*<\/\1?>)/gsi` | 留空。防止历史楼层变量块发给下一轮 AI 浪费 token。若勾了“仅影响显示”，下面两条美化正则将失效。 |
| 2 | `[不发送]界面占位符` | AI 输出（+在编辑时运行） | 仅影响后端提示词 | `<StatusPlaceHolderImpl/>` | 留空。**最大深度建议设 `2~3`**，防止长对话累积变卡。 |
| 3 | `[美化]变量更新中` | AI 输出 | 仅影响显示 | `/<(update(?:variable)?)>(?!.*<\/\1>)\s*((?:(?!<\1>).)*)\s*$/gsi` | 用折叠卡片 `<details>` 包装流式输出中的未闭合变量块。 |
| 4 | `[美化]完整变量更新` | AI 输出 | 仅影响显示 | `/<(update(?:variable)?)>\s*((?:(?!<\1>).)*)\s*<\/\1>/gsi` | 用折叠卡片 `<details>` 包装完整变量块，便于玩家和作者调试检查。 |
| +1 | `MVU状态栏`（可选） | AI 输出 | 仅影响显示 | `<StatusPlaceHolderImpl/>` | ```` ```html ... ``` ```` 动态 DOM 状态栏。如用酒馆助手角色脚本悬浮窗则无需此条。 |

> **兼容冲突兜底正则**：如果全局/预设正则把变量块干碎导致正文外漏，除了排查冲突正则，也可将变量块匹配正则替换为 `/<(update(?:variable)?)>([\s\S]*?)<\/\1>/gi`。

---

## 二、抗降智编写细则

### 1. 高健壮性 Zod 写法模板

核心痛点：**Zod 校验失败会产生连锁反应，单个字段类型不合法可能直接丢掉整个父对象**。

```js
import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';

// 兜底工具：AI 抽风把对象序列化成 JSON 字符串时自动解析回来
const parseStr = (schema) =>
  z.preprocess((val) => {
    if (typeof val === 'string') {
      try { return JSON.parse(val); } catch { return val; }
    }
    return val;
  }, schema);

export const Schema = z.object({
  世界: z.object({
    当前时间: z.coerce.string().catch('待初始化').prefault('待初始化'),
  }).prefault({}),
  主角: z.object({
    基本信息: z.object({
      姓名: z.coerce.string().catch('待初始化').prefault('待初始化'),
      年龄: z.coerce.string().catch('待初始化').prefault('待初始化'),
    }).prefault({}),
    状态值: z.object({
      血量: z.coerce.number().catch(100).transform(v => _.clamp(v, 0, 100)).prefault(100),
      精力: z.coerce.number().catch(100).transform(v => _.clamp(v, 0, 100)).prefault(100),
    }).prefault({}),
    物品栏: parseStr(z.record(
      z.string().describe('物品名称'),
      z.object({
        类别: z.coerce.string().catch('其他').prefault('其他'),
        数量: z.coerce.number().catch(1).transform(v => Math.max(0, Math.round(v))).prefault(1),
        简介: z.coerce.string().nullable().optional().transform(v => v ?? '').prefault(''),
      }).prefault({})
    )).prefault({}),
  }).prefault({}),
});

$(() => {
  registerMvuSchema(Schema);
});
```

#### 字段名前缀权限速查
| 前缀 | AI 可见 | AI 可更新 | 典型用途 |
|---|---|---|---|
| 无前缀 | ✅ | ✅ | 常规剧情变量 |
| `_` 开头（如 `_上限`） | ✅ | ❌ 只读 | 供 AI 参照但禁止改动的配置/常数 |
| `$` 开头（如 `$内部标记`） | ❌ 隐藏 | ✅ 可写 | 不暴露给正文上下文、仅后台记录的字段 |

### 2. `[mvu_update]变量输出格式` 改造规范

1. **在 `rule:` 后追加 `valid_paths:` 白名单**：直接列出每条合法路径、类型、枚举值及 `insert` 必需字段。
2. **改造 `<Analysis>` 思维链**：
   - 删除 `IN ENGLISH, no more than 80 words`。
   - 改为 `$(简体中文 限250字 逐条诘问)`（字数按卡体量设 200~400 字）。
   - 用列表写出每个模块的强制检查问题（例如：时间推进了吗？主角状态值变动或归零触发惩罚了吗？NPC 在场状态与好感变动了吗？预审队列有待审项吗？）。
3. **强调闭合标签**：在 `rule:` 中写明必须完整输出 `</JSONPatch>` 和 `</UpdateVariable>` 闭合标签。

### 3. `[mvu_update]变量更新规则` 电报体范式

特点：去废话、省 token、高注意力密度、明确写操作动词与防错规则。
```yaml
变量更新规则_电报体:
  世界状态:
    - 当前时间+日期随事件/休息/移动合理推进 禁静止
    - 当前地点随主角移动replace
  主角状态:
    - 血量/精力用delta加减(0~100) 归零必触发虚弱状态
    - 物品获得insert 消耗完remove 数量变化delta 单项操作禁整包覆盖物品栏
```

### 4. 动态 DOM 状态栏核心三步

严禁写死静态 HTML 数值。iframe 内读取后端变量三步：
1. 拿变量：`window.parent.getAllVariables()`（或指定楼层 `window.parent.Mvu.getMvuData({ type: 'message', message_id })`）
2. 取容器：`.stat_data`
3. 读路径：`stat["主角"]["状态值"]["血量"]`（键名必须与 Zod Schema 一字不差）

---

## 三、MVU 插件推荐配置

- **变量更新方式**：中大型卡优先选 **额外模型解析**（减少正文 AI 负担，避免流式截断）。
- **最大回复 token**：**务必拉到 `10000` 以上（建议直接拉满 `65535`）**；默认 `4096` 在大卡里极易截断 `</JSONPatch>`。
- **破限方案**：默认 `使用内置破限`；遇到“喵，收到了喵”空转时切换 `使用当前预设破限`。
- **兼容假流式**：使用假流式反代/模型时必须勾选。
- **请求策略**：`依次请求，失败后重试`，开启 `自动请求`。
- **火山方舟豆包端点参考**：
  - 按量计费：`https://ark.cn-beijing.volces.com/api/v3/chat/completions`
  - Coding Plan：`https://ark.cn-beijing.volces.com/api/coding`

---

## 四、三大进阶架构（骚操作）

### 1. 前端直接写入后端（开局捏人/设置页）
解决开局自定义设定无法靠首轮 AI 稳定写入的问题：
```js
// 1. 读当前消息的完整 MVU 数据
const msgId = window.parent.SillyTavern.getContext().chat.length - 1;
const data = window.parent.Mvu.getMvuData({ type: 'message', message_id: msgId });

// 2. 用 lodash _.set 修改目标路径
_.set(data.stat_data, '主角.状态值.血量', 80);

// 3. 整包替换写回（自动触发 Zod 校验）
await window.parent.Mvu.replaceMvuData(data, { type: 'message', message_id: msgId });
```

### 2. MVU 预审核队列（高自由度制造/自定义系统）
兼顾玩家自由创意与作者世界观约束的闭环：
1. **Zod** 增加待审队列字段（如 `预审队列: parseStr(z.record(z.string(), z.object({...}))).prefault({})`），`.describe('前端直接写入，禁止AI新增；AI审核后通过则insert至正式表并remove此项，不通过直接remove')`。
2. **前端** 提供输入表单，玩家提交自定义配方/技能/物品后通过 `replaceMvuData` 写入 `预审队列`。
3. **更新规则 + `<Analysis>`** 强制每轮检查 `预审队列`：按当前科技/资源/设定审核合理性 → 通过则 `insert` 正式表 + `remove` 待审项；不通过则 `remove` 待审项并在正文/反馈字段说明原因。

### 3. JS 全自动控制世界书（进阶 EJS）
替代高门槛、易写错的传统 EJS 装饰器，在酒馆助手角色脚本中监听 MVU 变量变更并直观切换世界书蓝绿灯开关：
```js
const WORLDBOOK_NAME = '你的世界书名';
const MANAGED_ENTRIES = new Set([
  '阶段一/基础规则',
  '阶段二/爆发规则',
  '专属分支/华国NPC摘要',
]);

let _runningPromise = null;
let _pendingSwitch = false;

async function runSwitchOnce() {
  const d = Mvu.getMvuData({ type: 'message', message_id: -1 });
  const stat = d?.stat_data || {};
  const phase = stat.世界?.阶段;

  const enable = new Set();
  if (phase === '秩序期') enable.add('阶段一/基础规则');
  if (phase === '爆发期') enable.add('阶段二/爆发规则');

  const entries = await TavernHelper.getWorldbook(WORLDBOOK_NAME);
  let changed = false;
  for (const e of entries) {
    if (!MANAGED_ENTRIES.has(e.name)) continue; // 只动受管条目
    const nextEnabled = enable.has(e.name);
    if (e.enabled !== nextEnabled) {
      e.enabled = nextEnabled;
      changed = true;
    }
  }
  if (!changed) return;

  // 若在 iframe 内运行需在父窗口执行；在角色脚本顶层环境可直接调用 TavernHelper.replaceWorldbook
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
```
> 注意：如果这段逻辑是从前端状态栏 iframe 中触发，直接调用 `TavernHelper.replaceWorldbook` 会失败，需要通过父窗口桥接执行。
