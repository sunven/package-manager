# Corepack 是一个只有缓存清理的管理器

Corepack 没有全局包清单，只有一份分发缓存；但它自带官方 `corepack cache clean`，清空主目录下的 `v1`。清理方案的入口是 `cleanup_plan(ManagerId)` 静态表，清理按钮又挂在管理器快照的路径卡上，所以「加一条 Corepack 清理」必须先决定 Corepack 在本工具中是什么。决定新增第 14 个管理器：状态为「不支持」，只观察一条缓存路径，清理方案只有一步委托命令；不做按版本选择，也不让本工具自己删目录。

## Considered Options

- 把 `corepack cache clean` 作为一步挂进 npm / pnpm / Yarn 的现有清理方案：改动最小，但会让某个管理器的方案去执行另一个管理器的 CLI，破坏「一个管理器的方案只由它自己的 CLI 组成」这个 allowlist 的性质。否决。
- 由本工具删除 `v1`，或把它移入废纸篓：Corepack 有官方清理命令，ADR-0001 的护栏删除只适用于官方 CLI 无能为力的对象；废纸篓留给不可重建的资产。否决。
- 新增第 14 个管理器，`Unsupported` + 单条 `CorepackCache` 路径 + 单步 `corepack cache clean`：与 Yarn 2+ 的既有形态一致。术语表中「不支持」只否认等价全局包清单，不否认该管理器的缓存路径、占用统计或清理能力。采纳。

## Consequences

- `v1` 里是按项目 `packageManager` 固定的 pnpm / Yarn 具体版本分发包，形态上接近 FVM 的 Flutter 版本，但仍定性为缓存：它们可由 Corepack 重新下载生成，不是用户主动安装的资产，因此走「清理」而非「卸载」。最坏后果不只是「下次变慢」，还包括必须联网重新下载、离线环境会失败；这一条写进确认文案，不改写「缓存」的术语定义。
- `corepack cache clean` 是全量清空 `v1`。Corepack 没有 `prune`，也没有按版本删除的子命令；不追加第二步、不做按版本选择、不扫描项目 `packageManager` 判断引用。`lastKnownGood.json` 和 `v1` 之外的文件不会被删除，文案如实说明，不承诺清空整个主目录。
- 应用启动时只从登录 shell 导入 PATH，`COREPACK_HOME` 与 `XDG_CACHE_HOME` 既不进入扫描也不进入清理子进程。观察与清理因此一致地指向 `~/.cache/node/corepack/v1`；自定义主目录的用户不在覆盖范围内，这是记录在案的边界，不为此改动全部管理器共用的环境初始化，也不向子进程注入环境变量。
- 不保证 PATH 上被执行的 corepack 与用户交互 shell 中的 corepack 是同一个；命令候选按应用 PATH 顺序解析，本工具只陈述位置事实。
- `corepack --version` 探测失败时快照为「未安装」，清理入口随之禁用，避免对不存在的 CLI 提供按钮。PATH 上存在多个 corepack 时不做版本下限判断，缺失子命令只会成为一次失败记录。
- 存量偏好通过一次性迁移自动启用 Corepack，之后不再改写用户的显式选择；清理与其他管理器共享维护历史外壳，结果不进废纸篓，也不提供撤销。
