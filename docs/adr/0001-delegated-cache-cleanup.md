# 清理动作一律委托给管理器自己的 CLI

Maven 本地仓库的整体禁止决定已由 [ADR-0036](./0036-maven-unreferenced-artifacts-use-scoped-trash.md) 部分替代：用户指定范围内的未引用构件可以经来源与路径核对后移入废纸篓；通用缓存清理表仍不提供 Maven 清理方案。本文原有“本地仓库全是缓存、没有官方子命令”的表述已由官方资料修正：仓库还包含本地安装资产，Dependency Plugin 支持定向 purge，但不提供全机未引用判断。

本工具需要为多个包管理器提供缓存清理能力，但其中 nvm、Maven、Cargo 三者**没有任何官方子命令**可以清理自己的缓存（nvm 是 shell function 无法 spawn；`~/.m2/repository` 本身就是缓存且无清理命令；`cargo clean` 清的是项目 target 而非 `CARGO_HOME`，`cargo cache` 是第三方插件）。我们决定：**清理只做委托清理**——本工具从一张 Rust 静态表中挑选 allowlisted 子命令，交由管理器自己的 CLI 执行删除，本工具不亲自删除文件。因此 nvm、Maven、Cargo 的管理器缓存**不提供清理方案**，只保留占用展示与命令复制。

## Considered Options

被否决的方案是让后端支持受约束的目录删除：只接受扫描逻辑产出的、`PathKind` 属于缓存白名单的路径，删除前校验路径位于预期根目录下。这能把覆盖率从 8/11 提到 11/11。

否决理由：它会把「安全」这个属性的落点从**架构**移到**路径推导逻辑的正确性**上，而后者是不可证明的。`CARGO_HOME` 读成空字符串、`NVM_DIR` 指向 home 本身、`mvn` 的 settings 解析退化——任何一处推导 bug 的后果都是不可逆的用户数据损失，且无法在生产环境补救。委托清理让越权删除在架构上不可能发生：本工具能表达的最大破坏力，等于管理器官方 CLI 自身的破坏力。

## Consequences

- 覆盖率被牺牲：11 个管理器里只有 8 个有清理能力，而未覆盖的 Maven 本地仓库和 Cargo registry 往往恰是占用最大的目录。这是有意的，不是遗漏。（计数是决策当时的口径；后续新增的管理器各自按同一约束评估，例如 Corepack 的委托清理见 [ADR-0041](./0041-corepack-is-a-cleanup-only-manager.md)，本文的委托清理约束不变。）
- **不要**因为「看起来漏了」而给 nvm / Maven / Cargo 加上缓存目录删除。要加，先撤销本 ADR。
- 本决定不排除单独的项目构建产物清理：`cargo clean` 清理项目 `target`，仍属于委托清理；它不是 Cargo 管理器的缓存清理方案。
- 本决策当时的唯一例外是 npm 的 `_npx` 目录：`npm cache clean --force` 只清 `_cacache` 不动 `_npx`，且 npm 官方无任何命令能清它。该例外以护栏删除形态存在——删除前断言路径为绝对路径、以 `npm config get cache` 的返回值为前缀、且 basename 恰为 `_npx`，任一断言不成立即报失败。后续新增的 Node 项目依赖目录例外见 [ADR-0004](./0004-node-dependency-directories-use-guarded-deletion.md)；它不是管理器缓存清理。新增护栏删除实例仍需要同等强度的身份断言论证。
