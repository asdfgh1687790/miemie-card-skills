---
description: 启动「MVU 积木开发工坊」可视化面板、导入现有 PNG/JSON 角色卡改造 MVU（含咩卡专项适配与自选图片美化），或执行 MVU 报错急诊体检
argument-hint: "[打开面板|导入卡 <路径>|美化|体检|隐藏按钮]"
---

这是「MVU 积木开发工坊（抗降智实战版）」命令入口。用户输入：$ARGUMENTS

先加载技能 `mvu-dev-studio`（读取它的 `SKILL.md`）。按以下场景执行：

1. **打开面板 / 参数为空 / 说「打开工坊」「搭积木」「自选图片美化」**：
   - 读取 `references/studio-panel.md`，用 Node 后台启动本技能目录下的 `scripts/studio.mjs`（加上 `--inject-button` 可在支持本机 CDP 的 ZCode 桌面端输入框旁自动挂载「🧱 MVU工坊」快捷按钮），并在内置浏览器中打开启动输出的带安全令牌本地链接。
2. **移除快捷按钮（参数含 `隐藏按钮` / `关闭按钮`）**：
   - 执行 `node "<技能目录>/scripts/studio.mjs" --remove-button`。
3. **直接改造已有卡或咩卡 / 生成 MVU 脚本**：
   - 读取 `references/mvu-anti-dumb-spec.md`，按「高健壮 Zod（`coerce`+`catch`+`prefault`+`parseStr`）+ `valid_paths` 白名单 + 中文逐条诘问 `<Analysis>` + 电报体规则 + 咩卡首轮定值待定 `-1` 与楼底直挂状态栏脚本」标准执行，保留原卡并输出新副本。
4. **MVU 报错排查与体检**：
   - 读取 `references/troubleshooting.md`，按四象限（变量块 / 变量管理器 / 状态栏 / 日志）定位根因，必要时运行 `scripts/lib/mvu-doctor.mjs` 对用户的 Zod、输出格式或 `<UpdateVariable>` 做静态扫描。
