# 咩咩制卡器 & 咩咩资料台（Agent Skill + AI 经验包）

面向 SillyTavern（酒馆）+《咩咩预设》体系的一套完整 Agent 技能与实战经验包，包含：

- **`skills/miemie-zhika-fullstack/`**（**咩咩制卡器** 2.0.0）+ **`commands/zhika.md`**（`/zhika`）
  - 完整咩系角色卡模板（`charV2` 16 栏位、4 类时间线、单条目设定、照相机地点、5 类世界规则、开场随机池、状态栏、6 段战斗思维链、话题池）、三波流水线、强制联网与资料覆盖门槛、只读格式自检与双载荷 PNG 打包工具，并保留深度心理、MVU、前端与数据库适配能力。
- **`skills/miemie-ziliao-fullstack/`**（**咩咩资料台** 1.2.1，可选）+ **`commands/ziliao.md`**（`/ziliao`）
  - 同样是 **Agent Skill（不是桌面软件）**。面向超大型或冷门作品，按 14 维度深度联网查资并生成带 `S`/`E` 证据台账的六类资料包。
- **`memory-pack/AI制卡经验包.md`**（**AI 实战经验包**）
  - 沉淀数十张大世界卡实战排雷经验：酒馆世界书工程防错 16 条铁律、反大模型幻觉考据 6 条铁律、角色去原作主角中心化、双门禁格式规范、外置文风、纯净 DLC 与「总控台发单 + 子对话执行 + 独立验收」协作规范。

---

## 快速安装（推荐直接交给 Agent 一句话搞定）

在你的 AI Agent 客户端（ZCode / Claude Code / DeepSeek Harness / Codex CLI）里，直接发送下面这段话（把仓库地址换成当前页面网址）：

```text
请帮我克隆这个仓库：https://github.com/asdfgh1687790/miemie-card-skills.git
1. 把仓库里 skills/ 下的 miemie-zhika-fullstack（咩咩制卡器）和 miemie-ziliao-fullstack（咩咩资料台）复制到你当前客户端对应的 skills 目录；
2. 把 commands/ 下的 zhika.md 和 ziliao.md 复制到对应的 commands 目录（如当前客户端支持斜杠命令）；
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
│  └─ miemie-ziliao-fullstack/  # 咩咩资料台 1.2.1 技能本体（可选）
├─ commands/
│  ├─ zhika.md                  # /zhika 快捷命令
│  └─ ziliao.md                 # /ziliao 快捷命令
├─ memory-pack/
│  └─ AI制卡经验包.md            # 给 AI 读的实战红线与记忆经验包
├─ .gitignore
└─ README.md
```

---

## 约定说明

- 免费分享交流，请勿用于商业用途。
- 制卡涉及的原作设定、文本与素材，请遵守原作者及版权方相关说明。
