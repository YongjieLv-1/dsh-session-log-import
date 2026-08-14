<p align="right">
  <strong>中文</strong> | <a href="./README.md">English</a>
</p>

# dsh-session-log-import

把 DeepSeek Harness 的 **会话日志导出 ZIP**（官方 "Session log" 导出按钮生成的归档）导入回本地会话存储的插件。导入后会话出现在会话列表中、可直接继续对话，子 Session 与附件（图片）一并恢复。

纯外挂实现：不修改 DSH 核心。host 半注册一个精确路由 `POST /api/session.import`，浏览器半注入会话头部按钮 + 拖拽对话框。

## 功能

- **根会话 + 子 Session + 附件全量导入**：`session.jsonl`（或 `.zstd`）作为根日志，`subagents/<id>/session.jsonl[.zstd]` 作为子会话，`media/<attachmentId>.<ext>` 作为附件，全部经官方 `SessionPersistence.create` + `append` 与 `attachments.saveImage` 重编码。
- **拖拽 / 选择文件上传**：会话头部 "Import log" 按钮打开对话框，可拖入 ZIP 或点选。
- **工作目录可指定**：默认填当前会话目录，可改为任意本地目录（`X-Import-Cwd` 请求头），跨机导入不会触发 `SessionCwdConflict`。
- **路径规范化**：`f:/dir/`、`F:\dir` 等统一为小写盘符 + 反斜杠，避免同一项目因大小写/分隔符差异被重复建目录。
- **导入后列表自动刷新**。
- **重复导入防护**：导入前预检所有会话 id，已存在则整体拒绝（`DUPLICATE_SESSION`），不留半成品。
- **安全解压 + 体积限制**：解压后单条目 ≤ 256 MiB、总解压 ≤ 512 MiB，防 zip bomb 与内存耗尽。
- **结构化错误码**：`DUPLICATE_SESSION` / `UNSUPPORTED_VERSION` / `MISSING_ROOT_LOG` / `BAD_ARCHIVE` / `EXPAND_LIMIT` / `INVALID_LOG`，浏览器半映射为中英文；`MISSING_ROOT_LOG` 附带 ZIP 实际条目名辅助诊断。
- **中英双语**：对话框与错误文案随界面语言切换。

## 安装

### 从 npm（发布后）

```bash
dsh plugin --profile web add dsh-session-log-import
dsh --profile web   # 重启生效
```

### 从 GitHub（源码安装）

```bash
dsh plugin --profile web add github:YongjieLv-1/dsh-session-log-import
```

pnpm ≥10 首次从 git 安装会拒绝运行 `prepare` 脚本，按 `dsh` 的提示把包名加入 profile 的 `pnpm-workspace.yaml` 的 `allowBuilds` 后重跑即可（本项目 `prepare` 只做产物完整性校验，不执行任何网络/编译代码）。

### 手动（本地开发）

```bash
# 1. 把整个目录放进 profile 的 node_modules（Cordis 从这里解析裸导入）
cp -r dsh-session-log-import "$HOME/.dsh/profiles/node_modules/"

# 2. 在 profile 的 cordis.patch.yml 里挂载
# - insert:
#     - id: session-log-import
#       name: 'dsh-session-log-import'

# 3. 重启 web profile
```

> host 半（`lib/index.js`）改动需重启 web profile；浏览器半（`lib/client.js`）改动刷新页面即可。

## 使用

1. 打开任一会话，点头部 **Import log** 按钮。
2. 对话框里确认/修改目标工作目录（默认当前会话目录）。
3. 把导出的 ZIP 拖入虚线区，或点 **选择文件…**。
4. 完成后会话出现在列表里；点开即可继续对话，图片附件正常显示。

> 若导入的会话 id 已存在于本机（如之前导入过），会被拒绝并提示先恢复原会话。ZIP 内的 `cwd` 仅当未指定目标目录时才被采用。

## 本地测试导入（本机必撞重复）

本机会话导出的 ZIP 保留原 id，导入必然触发 `DUPLICATE_SESSION` 防护。要看到成功路径，用附带工具改 id 再导入（只改 header 行，不触碰其余内容）：

```bash
node tools/rewrite-session-id.mjs session.zip session-copy-001 session-copy.zip
```

然后拖入 `session-copy.zip` 即可。

## 结构

```
dsh-session-log-import/
├── package.json             # dsh.bundle + dsh.client 声明（官方插件格式）
├── cordis.patch.yml         # bundle patch：安装后自动挂载插件行
├── scripts/prepare.mjs      # pnpm prepare 钩子：产物完整性校验
├── tools/
│   └── rewrite-session-id.mjs  # 安全改 id 工具（本地测试用）
├── lib/
│   ├── index.js             # host 半：/api/session.import 路由、解析、重编码
│   ├── client.js            # 浏览器半：会话头部按钮、对话框、拖拽
│   ├── invariant.js         # 断言工具
│   └── types/               # TypeScript 声明
└── README.md
```

## 边界与限制

- 单次导入一个 ZIP；批量请多次导入。
- 解压全内存（有上限），超大归档（>100 MiB 压缩）建议分多次导出。
- ZIP 内引用媒体若字节损坏，跳过该附件并告警，成功摘要提示跳过数量。
- host 半依赖 `ctx.sessionPersistence` / `ctx.attachments` / `ctx.webServer` / `ctx.logger`——DSH web profile 标准服务。

## 开发

- 修改 `lib/client.js` 后**刷新浏览器**即可（bundle 按磁盘内容提供）。
- 修改 `lib/index.js` 后需**重启 web profile**（host 模块不热载）。
- 本包无编译步骤：浏览器半是手写的 `window.__ModuleLoader__.load` 工厂，依赖与官方导出 bundle 相同的种子模块（`react`、`@deepseek-ai/dsh-client-runtime/client` 等）。`npm run prepare` 做安装时完整性校验。

## License

[MIT](./LICENSE)
