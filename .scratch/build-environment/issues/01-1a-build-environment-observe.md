# 1a：构建环境只读观察

Status: done

## 目标

支持 Xcode 与 Gradle 两个构建环境观察项：路径、目录占用、清单、观察覆盖度、设置开关、历史快照。只读，不清理，不进入维护候选收件箱。

## 验收

- [x] Xcode 观察 DerivedData、Archives、iOS DeviceSupport、CoreSimulator Caches、模拟器设备、UserData/Previews。
- [x] Gradle 观察 caches、wrapper/dists、daemon、native；存在时列出 build-cache-1。
- [x] 缺失路径显示「不存在」；清单不完整显示原因；模拟器设备不单独测量大小。
- [x] 两个观察项默认启用、可独立关闭；设置中可切换。
- [x] 观察覆盖度注册 `buildEnvironment:xcode`、`buildEnvironment:gradle`。
- [x] 构建环境快照按观察项保留最近 20 份，历史页可比较路径占用与清单。
- [x] 刷新当前构建环境、扫描全部构建环境可用。
- [x] 无清理按钮、无维护候选条目。
- [x] 自动测试与生产构建通过。

## 验证

见 [VERIFICATION.md](../VERIFICATION.md)。

## Comments

2026-12-07：按 PRD 与 ADR-0043 实现；真实路径扫描 Xcode `Ready`、Gradle `Ready`；全量前端测试 492 项通过。原生 Tauri dev 窗口已通过 Orca computer-use 验收：Xcode/Gradle 页面、缺失路径、扫描耗时与构建环境快照对比均正常。
