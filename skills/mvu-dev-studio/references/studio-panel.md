# 「MVU 积木开发工坊」内置可视化面板指南

本技能附带一个零外部依赖的本地中文 Web 面板（仅使用 Node 内建模块），专为小白与高效制卡设计，提供类似“积木编程”的拼接式 MVU 开发体验。

## 如何在 ZCode 中启动并打开

1. 以当前加载的技能目录为基准定位 `scripts/studio.mjs`。
2. 用 Bash 在后台启动本地服务（仅绑定 `127.0.0.1`，每次启动生成一次性安全令牌；加上 `--inject-button` 会同时在 ZCode 输入框换模型/任务进度左侧挂载「🧱 MVU工坊」快捷展开按钮）：

```bash
node "<技能目录>/scripts/studio.mjs" --workspace "<当前工作区目录>" --port 17961 --inject-button
```

> 若想移除输入框旁的快捷按钮，运行 `node "<技能目录>/scripts/studio.mjs" --remove-button`。

3. 从启动输出中读取打印的完整本地 URL（格式类似 `http://127.0.0.1:17961/?token=...`；若端口被占用会自动顺延）。
4. 加载 `browser-use:control-browser` 技能，使用 ZCode 内置浏览器（`agent.browsers.get("iab")`）打开该完整地址。不要将带令牌的地址分享或发布到外部。
5. 用通俗中文向用户介绍界面四个标签页，说明可以直接点积木拼接，保存导出后会生成文件与交接指令。

> 注意：不要省略 token，不要修改客户端源码。若同一会话中服务已在运行并已确认地址，可直接复用。

---

## 面板核心能力与五大工作区

0. **🎴 顶部「导入已有角色卡 + 咩系卡自动适配栏」**
   - **三种导入方式**：本机卡库一键快选（自动扫描工作区及 `MIEMIE_LATEST_DIR` / `最新卡_一键修理` / 酒馆 `characters` / `角色卡` 目录）、粘贴本地 `.png` / `.json` 路径、浏览器直接上传 PNG/JSON 文件。
   - **咩系卡智能识别与拆解**：检测到 `🗑️清空局部变量(别关)` / `{{setvar::status_format::...}}` / `<world_timeline>` / `<opening>` 等特征时自动亮起「🐑 已识别咩系沙盒卡」徽章，自动把旧 XML 状态栏的每个字段及 `<!-- 规则:... -->` 拆成积木块，自动启用「首轮定值待定(-1)」「脚本直挂楼底（跳过 0 楼与 `<opening>`）」「编译时关闭旧 XML 状态栏防串台」，并把原卡全部时间线篇章条目填进「JS 控世界书」下拉清单。
   - **一键编译输出 MVU 成品卡副本**：不改原卡，直接把 `tavern_helper.scripts`、`character_book.entries`（安全 `order` 排布）、`regex_scripts` 打包回保留原封面的 **`xxx_MVU版.png`**（同步 `ccv3` + `chara`）与 **`xxx_MVU版.json`**，保存在 `.mvu-dev-studio/compiled/`。

1. **🧱 积木搭变量（变量结构主界面）**
   - 7 种彩色变量积木（分组/文字/数值限幅/固定选项/布尔开关/动态列表/预审核队列），实时同步生成 Zod、initvar、`valid_paths` + 中文逐条诘问 `<Analysis>`、电报体规则。

2. **🎮 自由画布 & 皮肤（完全自定义游戏 UI + 分支树连线 + 呼出按钮）**
   - **自由画布 & 分支树连线**：多分页自由拖拽/缩放排版，支持 7 种游戏 UI 组件 + **SVG 分支树连线（直线 / 柔和曲线 / 折线阶梯，支持虚线、发光色与方向点）**；支持**前置解锁联动**（设起点变量满足 `>=` / `=` / 已激活才点亮连线，未满足时自动锁定变暗下游节点并拦截点击提示）。提供「🔗 连线」点对点秒连、「🌿 插入分支树」一键放 3 层树，内置「⚔️ 英雄联盟（含主副系连线符文页 + 六神装 + 技能加点）」「🌳 技能天赋分支树（前置解锁 + 发光连线）」「🛡️ RPG 纸娃娃」「🌸 恋爱换装」4 套模板以及「▶ 试玩」交互模式。
   - **呼出按钮 & 外观皮肤（折叠式清爽抽屉）**：4 种面板形态（楼底内嵌 / 悬浮卡 / 居中弹窗 / 右侧抽屉）、9 种按钮位置（含允许拖动）、8 种形状（含透明异形纯图按钮）、导入透明图片当按钮/背景/头像，附带酒馆实机点击预览。

3. **⚙️ 正则与进阶积木工坊**
   - **4+1 局部正则一键生成器**：可视化开关（调试保留美化块 vs 完全隐藏、占位符最大深度 2~3、防冲突兼容正则开关），一键复制每条正则或直接导出可导入 SillyTavern 的正则 JSON。
   - **进阶积木三件套**：
     - **开局前端写回后端积木**：选定要写回的变量积木，自动生成 `Mvu.getMvuData` → `_.set` → `Mvu.replaceMvuData` 代码块。
     - **MVU 预审核队列闭环**：自动生成前端提交表单代码 + AI 审核规则。
     - **JS 全自动控世界书（进阶 EJS）**：像拼 `如果 [变量] [等于/大于] [某值] 就开启 [世界书条目]` 一样点选规则积木，自动生成带 `_runningPromise` + `_pendingSwitch` 防重入锁的完整角色脚本。

3. **🩺 MVU 体检 & 报错急诊室**
   - **小白四步急诊问诊**：勾选当前看到的 4 个现象（变量块 / 变量管理器 / 状态栏 / 日志报错），立刻给出病因诊断与逐条操作处方。
   - **代码/日志自动体检器**：把你的 Zod Schema、AI 输出的 `<UpdateVariable>` 块或 `[mvu_update]变量输出格式` 贴进去，自动静态检测：
     - 裸 `z.number()` / `z.string()` 缺少 `coerce`/`catch`/`prefault` 的脆弱点
     - JSONPatch 路径是否命中当前积木树的 `valid_paths`、是否误改 `_` 只读字段、数组/对象 `op` 是否合法
     - `<UpdateVariable>` / `<JSONPatch>` 标签是否未闭合（截断预警）
     - 输出格式里是否残留坑人的 `IN ENGLISH, no more than 80 words` 或缺失 `valid_paths`

4. **📦 打包导出 & 交给 ZCode**
   - 支持保存当前积木蓝图到 `<工作区>/.mvu-dev-studio/blueprints/`，随时加载继续编辑。
   - 支持一键导出整套即用组件包到 `<工作区>/.mvu-dev-studio/exports/<项目名>-<时间戳>/`（包含 `01_mvu_loader.js`、`02_zod_schema.js`、`03_worldbook_entries.json`、`04_regex_scripts.json`、`05_status_bar.html`、`06_advanced_scripts.js`、`README_安装指南.md`）。
   - 生成一段可直接发给当前 ZCode 会话的交接指令（例如让 ZCode 将导出的组件整合进某张本地角色卡 PNG/JSON）。

---

## 维护与验证命令

```bash
node --check "<技能目录>/scripts/studio.mjs"
node --check "<技能目录>/assets/studio/app.js"
node --test "<技能目录>/scripts/studio.test.mjs"
```
