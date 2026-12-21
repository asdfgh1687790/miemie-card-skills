# 咩咩制卡器 & 咩咩资料台（Agent Skill + AI 经验包）

面向 SillyTavern（酒馆）+《咩咩预设》体系的一套完整 Agent 技能与实战经验包，包含：

- **`skills/miemie-zhika-fullstack/`**（**咩咩制卡器** 2.0.0）+ **`commands/zhika.md`**（`/zhika`）
  - 完整咩系角色卡模板（`charV2` 16 栏位、4 类时间线、单条目设定、照相机地点、5 类世界规则、开场随机池、状态栏、6 段战斗思维链、话题池）、三波流水线、强制联网与资料覆盖门槛、只读格式自检与双载荷 PNG 打包工具，并保留深度心理、MVU、前端与数据库适配能力。
- **`skills/miemie-ziliao-fullstack/`**（**咩咩资料台** 1.2.1，可选）+ **`commands/ziliao.md`**（`/ziliao`）
  - 同样是 **Agent Skill（不是桌面软件）**。面向超大型或冷门作品，按 14 维度深度联网查资并生成带 `S`/`E` 证据台账的六类资料包。
- **`skills/mvu-dev-studio/`**（**MVU 积木开发工坊** 0.6.0）+ **`commands/mvu-studio.md`**（`/mvu-studio`）
  - 面向“后哈基米时代”的 **SillyTavern MVU 积木式可视化开发工坊与抗降智实战 Skill**（零 npm 依赖，纯 Node 内建模块，清爽 4 区单行顶栏 + 折叠抽屉界面）：
    - **🎮 自由画布游戏面板 & 分支树连线设计器（SVG 连线 + 前置解锁 + MVU 双向写回）**：作者可从零排版任意游戏界面，支持 7 种可拖拽/缩放组件、**SVG 分支树连线（直线 / 柔和曲线 / 折线阶梯，支持前置条件自动点亮连线与锁定下游节点）**、一键「🌿 插入分支树」与点对点「🔗 连线」模式；内置 **⚔️ 英雄联盟三页模板（带连线符文页 / 六神装装备栏 / 技能加点）**、**🌳 技能天赋分支树（前置解锁 + 发光连线）**、**🛡️ RPG 纸娃娃装备页**、**🌸 恋爱换装好感环页**，支持按变量值自动切图与「▶ 试玩」实时点击测试。
    - **导入已有 PNG/JSON 角色卡 + 咩系沙盒卡专项适配**：自动扫描/导入本机已有角色卡，识别 `🗑️清空局部变量` / `status_format` / `<world_timeline>` / `<opening>` 等咩卡特征；自动把原 XML 状态栏字段与 `<!-- 规则:... -->` 拆解为积木块、启用首轮定值待定(`-1`)、编译时自动关闭旧 XML 状态栏防串台、默认采用跳过 0 楼与 `<opening>` 的楼底直挂状态栏脚本，并一键编译输出保留原封面且同步 `ccv3`+`chara` 双块的 MVU 成品卡副本（PNG+JSON）。
    - **🎨 自定义面板形态、按钮位置/形状/图片与状态栏美化**：支持 4 种面板展开形态（楼底内嵌 / 贴近按钮悬浮卡片 / 居中弹窗带遮罩 / 右侧滑出抽屉）、9 种按钮停靠位置（楼底左中右 + 屏幕悬浮六位 + X/Y 边距 + 允许玩家拖动）、8 种按钮形状（胶囊/圆形/圆角方/直角/菱形/六边形/盾牌/**透明异形纯图无框按钮**），支持**导入保留透明底的本地图片当按钮/背景/头像**、图床外链或一键复用原卡封面，搭配 6 套主题预设、自由取色与自定义 CSS。
    - **抗降智全链路生成 + 进阶三件套 + 急诊体检室**：实时联动生成高健壮 Zod（`coerce`+`catch`+`prefault`+`parseStr`）、`initvar` YAML、`valid_paths` 白名单 + 中文逐条诘问 `<Analysis>`、电报体规则、`4+1` 局部正则、前端直写后端 / MVU 预审核队列 / JS 自动控世界书（进阶 EJS），以及小白 4 步报错急诊室与静态代码体检器；在 ZCode 桌面端还支持 `--inject-button` 在输入框旁挂载「🧱 MVU工坊」快捷浮窗按钮。
- **`memory-pack/AI制卡经验包.md`**（**AI 实战经验包**）
  - 沉淀数十张大世界卡实战排雷经验：酒馆世界书工程防错 16 条铁律、反大模型幻觉考据 7 条铁律（含反脚本批量套壳假人）、角色去原作主角中心化、双门禁格式规范、纯净 `<world_timeline>` 零杂项头、外置文风、纯净 DLC 与「总控台发单 + 子对话执行 + 独立验收」协作规范。
- **`tools/`**（**工业级分片蓝图编译器 + 硬核体检 v3 + 并发安全门禁钩子**，零外部依赖 Node.js）
  - `init_card.js` / `compile_card.js` / `extract_to_blueprint.js` / `card_builder_lib.js`：把大卡拆成 `blueprint/` 纯 JSON 小片（每片 8~15 条）+ `00_manifest.json` 总账本强对账，杜绝手写打包脚本错格式与大卡写到后半段偷懒缩水，支持千条级老卡无损反解与增量重编译；
  - `audit_latest_cards.js`（v3）：内置 V2/V3 双块校验、咩咩制卡台模板硬检、时间线零杂项头检测、反批量套壳假人检测、地点状态栏仿真与 `ST/worlds` 双结构检测；
  - `card_qa_gate.js` + `zcode-config.example.json` + `AGENTS.example.md`：ZCode 工作区开机契约与并发安全自动门禁钩子（按会话精准绑定各自产出的卡，多 IP 并发 0 串扰，未达 0 硬错自动拦回修复）。

---

## 快速安装（推荐直接交给 Agent 一句话搞定）

在你的 AI Agent 客户端（ZCode / Claude Code / DeepSeek Harness / Codex CLI）里，直接发送下面这段话（把仓库地址换成当前页面网址）：

```text
请帮我克隆这个仓库：https://github.com/asdfgh1687790/miemie-card-skills.git
1. 把仓库里 skills/ 下的 miemie-zhika-fullstack（咩咩制卡器）、miemie-ziliao-fullstack（咩咩资料台）和 mvu-dev-studio（MVU 积木开发工坊）复制到你当前客户端对应的 skills 目录；
2. 把 commands/ 下的 zhika.md、ziliao.md 和 mvu-studio.md 复制到对应的 commands 目录（如当前客户端支持斜杠命令）；
3. 完整读取 memory-pack/AI制卡经验包.md，将其中的全部制卡红线与验收规范保存为我的长期项目记忆（若未安装记忆插件，请把它复制到我当前工作区并在规则文件中引用）；
4. 完成后告诉我重启客户端即可生效。
```

---

## 手动文件安装（通用）

1. 下载或 `git clone` 本仓库。
2. **复制技能本体**（注意不要多套一层壳，确保目标目录下直接看到 `SKILL.md`）：
   - 将 `skills/miemie-zhika-fullstack` 复制到客户端技能目录（可选同时复制 `skills/miemie-ziliao-fullstack`）：
     - **ZCode**：`~/.zcode/skills/`
     - **Claude Code**：`~/.claude/skills/`
     - **DeepSeek Harness (DSH)**：`~/.dsh/skills/`
     - **Codex CLI**：`~/.codex/skills/`（`$CODEX_HOME/skills/`）
3. **复制快捷命令**（如客户端支持斜杠命令）：
   - 将 `commands/zhika.md`（及可选 `commands/ziliao.md`）复制到 `~/.zcode/commands/` 或 `~/.claude/commands/`。
4. **导入经验包**：
   - 将 `memory-pack/AI制卡经验包.md` 放入你的制卡工作区，或让 Agent 读取写入记忆插件（如 Hindsight / 项目记忆）。
5. **完全重启客户端**，输入 `/zhika`（或直接用中文下制卡指令）即可开始使用。

---

## 运行依赖与推荐搭配

- **Python 3.10+**（仅使用标准库，用于运行自带格式自检与打包脚本）
- **Node.js 22.5+**（用于运行免费联网搜索插件 `dsh-free-search`）
- **免费联网搜索插件**：推荐 [`dsh-free-search`](https://github.com/DDDMUC/dsh-free-search)（免 Key 零成本，满足强制联网核验正文要求）
- **咩咩制卡台 v2.2.0**：配合其中的本地离线【修卡台】完成最终结构体检与换高清封面
- **SillyTavern（酒馆）+《咩咩预设》**：最终实机验书与游玩环境

---

## 仓库目录结构

```text
miemie-card-skills/
├─ skills/
│  ├─ miemie-zhika-fullstack/   # 咩咩制卡器 2.0.0 技能本体
│  ├─ miemie-ziliao-fullstack/  # 咩咩资料台 1.2.1 技能本体（可选）
│  └─ mvu-dev-studio/           # MVU 积木开发工坊 0.6.0（清爽4区/分支树连线/导入咩卡/图片按钮/报错急诊）
├─ commands/
│  ├─ zhika.md                  # /zhika 快捷命令
│  ├─ ziliao.md                 # /ziliao 快捷命令
│  └─ mvu-studio.md             # /mvu-studio 快捷命令
├─ memory-pack/
│  └─ AI制卡经验包.md            # 给 AI 读的实战红线与记忆经验包
├─ tools/                       # 工业级分片蓝图编译器 + v3 体检门禁 + ZCode 并发安全钩子
│  ├─ init_card.js              # 初始化分片 blueprint/ 与 00_manifest.json 总账本
│  ├─ compile_card.js           # 单片秒检(--check-file) / 进度看板(--status) / 一键编译与仲裁
│  ├─ extract_to_blueprint.js   # 现有 PNG 卡（含千条巨卡）无损反解为分片蓝图
│  ├─ card_builder_lib.js       # 公共打包底座（双块 V2/V3 PNG + 原生 ST/worlds 双结构）
│  ├─ audit_latest_cards.js     # v3 硬核全维度体检（零外部依赖）
│  ├─ card_qa_gate.js           # ZCode 并发安全项目级门禁钩子脚本
│  ├─ zcode-config.example.json # ZCode .zcode/config.json 钩子配置模板
│  └─ AGENTS.example.md         # 工作区 AGENTS.md 开机铁律模板
├─ .gitignore
└─ README.md
```

---

## 约定说明

- 免费分享交流，请勿用于商业用途。
- 制卡涉及的原作设定、文本与素材，请遵守原作者及版权方相关说明。
