# 构建环境、维护候选与常驻观察

Status: in-progress

## 目标

在不破坏「观察优先、受约束维护」契约的前提下，补齐 Xcode/Gradle 覆盖，增加跨域维护候选收件箱、统一安全动作层与 opt-in 常驻观察。术语见 [CONTEXT.md](../../CONTEXT.md)；本轮决策见 ADR-0043 至 ADR-0047。

## 已确认决策

2026-12-07，用户通过 `grill-with-docs` 完成访谈，并对两轮推荐回复「按推荐」、最终回复「确认」：

- 交付顺序：1a 构建环境只读 → 2 维护候选收件箱 → 3 安全动作层 → 1b 构建环境清理 → 5 常驻观察。每个切片独立发布；#4 Playbook 延后。
- Xcode/Gradle 是「构建环境」观察项，不是管理器；独立目的地，不复用「包管理器」页。
- Xcode v1 只清 DerivedData；Archives、iOS DeviceSupport、模拟器设备只观察。模拟器删除与 Archives 移除另立用户资产操作，不在本轮。
- Gradle 先只观察；1b 按对象选择版本树、`modules-2`、wrapper dists、daemon 日志，默认不勾选；执行前要求无 Gradle daemon/构建，无 force override。
- 收件箱只读，产品名「维护候选」，位于总览第四个 tab；只收已有维护操作与操作资格的对象；不收复核信号、任意磁盘扫描条目、卸载资产。v1 只接 manager 清理 + projectCleanup。
- 收件箱由 Rust 维护的 `maintenance-candidates.json` 驱动；各域扫描后发布/替换条目；收件箱永不触发扫描。
- 安全动作层做薄：共享 preflight/preview，先覆盖文件型废纸篓操作，再覆盖护栏删除；委托 CLI 只做预演与回执。
- 废纸篓恢复先做 1–2 天 NSFileManager spike；成功才承诺应用内恢复，失败回退「打开废纸篓」。
- 常驻观察 opt-in 默认关闭；v1 有 Tauri 菜单栏，不发系统通知，不随登录启动。

## 领域模型

新增术语：构建环境、Xcode 开发数据、Gradle 缓存、模拟器设备、构建环境快照、构建环境维护、维护候选、维护候选索引、废纸篓恢复。既有术语「管理器」「快照」「维护领域」「维护记录」「护栏删除」已同步更新。

## 切片范围

### 1a 构建环境只读

- 新目的地「构建环境」，ObservationItem：`buildEnvironment:xcode`、`buildEnvironment:gradle`；默认启用、可独立关闭，没有「最后一个不能关」的锁。
- Xcode：DerivedData 条目、Archives 日期包、iOS DeviceSupport、模拟器设备元数据、CoreSimulator Caches、UserData/Previews；测量路径占用，缺失显示不存在。
- Gradle：`caches` 版本树与 `modules-2`、`wrapper/dists`、`daemon`、`native`；存在时列出 `build-cache-1`。
- 观察覆盖度、设置、刷新、构建环境扫描全部接入；全局「扫描已启用管理器」仍只管管理器。
- 构建环境快照按观察项各保留最近 20 份并进入历史；只比较占用与清单，不比较包/版本。
- 不做清理，不进入收件箱。

### 2 维护候选收件箱

- Rust 索引 + 收件箱 tab + 分组排序 + snooze/ignore + 深链到来源页。
- v1 发布 manager 清理与 projectCleanup 候选；Maven 构件、VS Code、会话延后。

### 3 安全动作层

- NSFileManager 废纸篓 spike；trash receipts；trashRestore 领域；共享 preflight/preview；按 disk_removal → Node 依赖目录 → Maven → VS Code/会话 → 构建环境迁移。

### 1b 构建环境清理

- Xcode DerivedData 整目录护栏移入废纸篓；Gradle 按对象护栏删除；进程守卫；维护历史；候选进入收件箱。

### 5 常驻观察

- opt-in 菜单栏 + FSEvents/notify + dirty 标记 + 懒重测；JSON 索引；关闭窗口隐藏；暂停/退出；无通知、无登录启动。

## 1a 非目标

- 不删除或清理任何 Xcode/Gradle 数据。
- 不测量模拟器逐设备大小；只给总数与总占用，逐设备大小按需。
- 不支持自定义 DerivedData 位置或 `GRADLE_USER_HOME`。
- 不把构建环境加入全局「扫描已启用管理器」。
- 不进入维护候选收件箱。

## 1a 验收

- 本机读到 Xcode 约 11.6 GiB（DerivedData 0.84 / Archives 1.28 / Simulator Devices 9.47）与 Gradle 约 6.45 GiB 的路径、占用与清单；缺失路径显示「不存在」。
- 两个观察项出现在观察覆盖度与设置；开关生效并持久化。
- 构建环境快照进入历史，各保留最近 20 份；不比较包/版本。
- 刷新与扫描全部构建环境可用；切换页面保留结果；无效/不完整状态如实展示。
- 无清理按钮、无维护候选条目；现有测试全绿。

## 验证

实现后补 [VERIFICATION.md](./VERIFICATION.md)，记录自动测试、真实路径扫描、界面检查与验证边界。

## Comments

2026-12-07：用户调用 `grill-with-docs`，按 `grilling` 与 `domain-modeling` 访谈。两轮推荐均回复「按推荐」，最终回复「确认」；授权先写 CONTEXT/ADR/PRD，再从 1a 的类型与观察项开始实现。

2026-12-07：1a 已实现并验证，见 [issues/01-1a-build-environment-observe.md](./issues/01-1a-build-environment-observe.md) 与 [VERIFICATION.md](./VERIFICATION.md)。Xcode/Gradle 只读页面、覆盖度、设置与快照历史已接入；清理、收件箱、安全层与常驻观察尚未开始，PRD 保持 in-progress。
