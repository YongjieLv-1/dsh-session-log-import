<div align="center">

# 📥 dsh-session-log-import

**把 DeepSeek Harness 的会话日志导出 ZIP 导回本地 — 会话、子 Session、附件一步恢复。**

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](./LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-rc.6-4f7cff)](https://github.com/deepseek-ai/DeepSeek-Harness)
[![Platform](https://img.shields.io/badge/platform-web-8b5cf6)](https://github.com/deepseek-ai/DeepSeek-Harness)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-f97316)](CONTRIBUTING.md)

**[中文](README.zh.md)** · **[English](README.md)**

</div>

---

[DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) (DSH) 的纯外挂插件：把官方 **"Session log"** 导出按钮生成的归档导回本地会话存储。导入后会话出现在会话列表中、可直接继续对话，子 Session 与图片附件一并恢复。

不修改 DSH 核心：**host 半**注册一个精确路由（`POST /api/session.import`）；**浏览器半**注入会话头部按钮 + 拖拽对话框。

## ✨ 功能

| | |
|---|---|
| 🗂️ **全量导入** | 根会话 + 子 Session + 附件，全部经官方 `SessionPersistence.create`/`append` 与 `attachments.saveImage` 路径重编码 |
| 🎯 **目标工作目录** | 可选任意本地目录（默认当前会话 cwd）；跨机导入不会触发 `SessionCwdConflict` |
| 🖱️ **拖拽上传** | 把 ZIP 拖入对话框，或点 **选择文件…** |
| 🔁 **列表自动刷新** | 导入成功后会话列表即时更新 |
| 🛡️ **重复导入防护** | 预检所有会话 id，已存在则整体拒绝（`DUPLICATE_SESSION`）— 不留半成品 |
| 🧱 **防 zip bomb** | 解压后单条目 ≤ 256 MiB、总解压 ≤ 512 MiB |
| 🌏 **中英双语** | 对话框与错误文案随界面语言切换 |
| 🔎 **可诊断** | 结构化错误码；`MISSING_ROOT_LOG` 附带 ZIP 实际条目名 |

## 🚀 快速开始

<details open>
<summary><b>安装</b></summary>

```bash
# 从 npm（发布后）
dsh plugin --profile web add dsh-session-log-import

# 或从 GitHub
dsh plugin --profile web add github:YongjieLv-code/dsh-session-log-import

# 重启生效
dsh --profile web
```

> **pnpm ≥ 10**：首次从 git 安装会拒绝运行 `prepare` 脚本。按 `dsh` 的提示——把包名加入 profile 的 `pnpm-workspace.yaml` 的 `allowBuilds` 后重跑即可。本项目 `prepare` 只做产物完整性校验，不执行任何网络/编译代码。

</details>

<details>
<summary><b>使用</b></summary>

1. 打开任一会话，点头部 **Import log** 按钮。
2. 确认/修改目标工作目录（默认当前会话 cwd）。
3. 把导出的 ZIP 拖入虚线区，或点 **选择文件…**。
4. 会话出现在列表里——点开即可继续对话，图片附件正常显示。

</details>

<details>
<summary><b>本地测试</b>（本机必撞重复）</summary>

本机导出的 ZIP 保留原会话 id，导入必然触发 `DUPLICATE_SESSION` 防护。要看到成功路径，用附带工具改 id 再导入——它只改 header 行：

```bash
node tools/rewrite-session-id.mjs session.zip session-copy-001 session-copy.zip
```

然后拖入 `session-copy.zip` 即可。

</details>

## 🧩 工作原理

```
   浏览器半                          host 半
┌───────────────────────┐     ┌──────────────────────────────────────┐
│  Import log 按钮      │     │  POST /api/session.import            │
│  拖拽对话框           │────▶│  ├─ 解压（限大小）                   │
│  cwd 输入框           │     │  ├─ 校验 header/version/seq          │
│  中英错误文案         │     │  ├─ 重复 id 预检                     │
└───────────────────────┘     │  ├─ create + append（官方路径）     │
                              │  └─ saveImage（内容寻址）            │
                              └──────────────────────────────────────┘
```

## 📦 包结构

```
dsh-session-log-import/
├── package.json              # dsh.bundle + dsh.client 声明
├── cordis.patch.yml          # bundle patch — 安装后自动挂载插件行
├── scripts/prepare.mjs       # pnpm prepare 钩子（产物校验）
├── tools/
│   └── rewrite-session-id.mjs  # 安全改 id 工具（本地测试用）
└── lib/
    ├── index.js              # host 半 — 导入路由、解析、重编码
    ├── client.js             # 浏览器半 — 按钮、对话框、拖拽
    ├── invariant.js          # 断言工具
    └── types/                # TypeScript 声明
```

## ⚠️ 边界与限制

- 单次导入一个 ZIP；批量请多次导入。
- 解压全内存（有上限）；超大归档（>100 MiB 压缩）建议分多次导出。
- ZIP 内引用媒体若字节损坏，跳过该附件并告警；成功摘要提示跳过数量。
- host 半依赖 DSH web profile 标准服务：`ctx.sessionPersistence` / `ctx.attachments` / `ctx.webServer` / `ctx.logger`。

## 🛠️ 开发

- **`lib/client.js`** 改动 → 刷新浏览器（bundle 按磁盘内容提供）。
- **`lib/index.js`** 改动 → 重启 web profile（host 模块不热载）。
- 无编译步骤：浏览器半是手写的 `window.__ModuleLoader__.load` 工厂，依赖与官方导出 bundle 相同的种子模块（`react`、`@deepseek-ai/dsh-client-runtime/client` 等）。
- `npm run prepare` 做安装时完整性校验。

## 📄 License

[MIT](./LICENSE) — Copyright © 2026 [YongjieLv-code](https://github.com/YongjieLv-code)
