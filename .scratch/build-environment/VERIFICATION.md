# 构建环境 1a 验证

Status: done

日期：2026-12-07。需求依据：[PRD.md](./PRD.md)、[ADR-0043](../../docs/adr/0043-build-environments-are-not-managers.md)。

## 实现

- `src-tauri/src/build_environment.rs`：Xcode/Gradle 只读扫描、路径测量、DerivedData/Archives/DeviceSupport/模拟器/缓存清单、模拟器设备元数据、缺失与不完整状态、进度通知与会话来源。
- `src-tauri/src/build_environment_history.rs`：按观察项保留最近 20 份构建环境快照，原子写，损坏/未来版本不覆盖。
- `src-tauri/src/types.rs`、`src-tauri/src/lib.rs`、`src-tauri/src/observation_ledger.rs`：构建环境类型、扫描/保存/读取命令、观察项注册。
- 前端：`src/types.ts`、`src/constants.ts`、`src/observationItems.ts`、`src/observationCoverage.ts`、`src/observationFacts.ts` 接入两个观察项与覆盖度；`src/buildEnvironmentSettings.ts`、`src/buildEnvironmentWorkflow.ts`、`src/buildEnvironmentTauriEffects.ts`、`src/buildEnvironmentHistory.ts`、`src/hooks/useBuildEnvironments.ts`、`src/hooks/useBuildEnvironmentHistory.ts` 提供扫描、快照与设置；`src/components/BuildEnvironmentPage.tsx`、`src/components/BuildEnvironmentSnapshotHistory.tsx` 提供页面与历史比较；Shell/App/Settings/History 接入导航、设置和历史 tab。

## 自动验证

| 检查 | 结果 |
| --- | --- |
| `pnpm exec tsc --noEmit` | 通过 |
| `pnpm test` | 65 个文件、492 项测试通过 |
| `pnpm build` | 通过；保留既有主包超过 500 kB 提示 |
| `cargo test --lib build_environment --quiet` | 9 项通过，1 项真实路径检查按约定忽略 |
| `cargo test --lib --quiet` | 404 项通过，1 项既有环境探测超时失败，5 项忽略 |
| `rustfmt src/build_environment.rs src/build_environment_history.rs` | 已格式化 |

`cargo test --lib` 的失败项是既有的 `app_environment::tests::gui_launch_finds_npm_and_its_node_interpreter_from_zshrc`：`npm --version` 在当前测试环境下超过 1 秒超时，与本功能无关；磁盘扫描验证记录中已出现同类超时。构建环境测试不依赖该探测。

## 真实路径扫描

使用显式忽略测试执行本机真实扫描：

```sh
cd src-tauri
cargo test --lib build_environment::tests::inspect_real_build_environments -- --ignored --exact --nocapture
```

2026-12-07 结果：

- Xcode：`Ready`，4,110 ms，无问题。DerivedData 903,180,288 字节；Archives 1,373,163,520；iOS DeviceSupport 不存在；CoreSimulator Caches 0；CoreSimulator Devices 10,173,046,784；UserData/Previews 0。DerivedData 10 个条目、Archives 17 个条目、模拟器设备 53 个，清单均完整。
- Gradle：`Ready`，3,543 ms，无问题。caches 5,122,285,568 字节；wrapper/dists 1,724,289,024；daemon 78,655,488；native 1,892,352。清单 7/11/5/7 个条目，均完整；版本树包含 8.13、8.14、9.2.0。
- 观察来源与 `~/Library/Developer/Xcode`、`~/Library/Developer/CoreSimulator`、`~/.gradle` 的规范化路径绑定；自定义位置未覆盖。

## 界面验证

- `BuildEnvironmentPage` 组件测试覆盖：路径与大小、缺失路径显示「不存在」、清单条目、扫描耗时、刷新回调、无启用观察项的空态。
- `BuildEnvironmentSnapshotHistory` 与历史比较由 `buildEnvironmentHistory.test.ts` 覆盖路径差值、清单差值与来源/完整性拒绝。
- 生产构建通过。
- 原生 Tauri dev 窗口通过 Orca computer-use 验收（浅色主题、1180×760）：
  - 侧边栏出现「观察 → 构建环境」；进入后自动读取 Xcode，页面显示「≥ 11.6 GB」「6 项路径」「80 项清单」，DerivedData 861.3 MB、Archives 1.3 GB、iOS DeviceSupport「不存在」，扫描耗时 2632 ms。
  - 切到 Gradle 后显示「6.5 GB」「4 项路径」「30 项清单」，Gradle 缓存 4.8 GB、wrapper 分发 1.6 GB、daemon 日志 75.0 MB，扫描耗时 2329 ms。
  - 历史 → 构建环境快照：选择两次 Xcode 观察后显示路径占用变化；DerivedData 861.3 MB → 861.3 MB（0 B）、Archives 1.3 GB → 1.3 GB（0 B）、iOS DeviceSupport「无法计算变化」；与不完整/缺失路径的展示规则一致。
  - 上述数据来自 dev 二进制与真实本机路径，不是夹具；安装版 `Clean Up.app` 未更新。
- 页面沿用现有 Hum 主题与 `path-card` / `manager-observation-strip` 样式；清单使用现有卡片与表格节奏。未新增装饰性动效。

## 验证边界

- 不测量模拟器逐设备大小；只列出设备元数据与设备目录总占用。`du` 按分配块统计，APFS 克隆/硬链接可能使物理占用低于显示值。
- 不清理任何 Xcode/Gradle 数据；不验证清理路径、进程守卫或废纸篓恢复。
- 自定义 `IDECustomDerivedDataLocation` 与 `GRADLE_USER_HOME` 不在覆盖内；只认默认路径。
- 模拟器设备依赖 `xcrun simctl`；命令缺失、超时或输出无法解析时状态为 `Partial` 并保留路径观察。
- 扫描耗时为当前机器单次测量，不构成性能承诺。
- 原生窗口只在浅色主题、1180×760 下验收；深色主题、窄屏布局与滚动到清单末尾未单独验收。
- 构建环境页面目前只读；清理、进程守卫、废纸篓恢复和收件箱尚未实现，未做对应验收。
