# Docker 清理回收未使用匿名卷

`CONTEXT.md` 把「清理」定义为回收可重建派生数据，但 Docker 计划新增第三步 `docker volume prune -f`，删除未被任何容器引用的匿名卷——卷内容不承诺可重建，这是继 [ADR-0002](./0002-homebrew-cleanup-exceeds-cache-scope.md) 之后第二处记录在案的越界。选择只删匿名卷而非全部未使用卷，是因为具名卷通常是有意保留的用户资产（数据库、配置，`docker compose down` 后刻意保留的卷就是典型场景）；Docker 自 Engine 23（API 1.42）起默认只删除匿名卷，本工具据此不传 `-a`，并在执行前探测 Server API，低于 1.42 或无法核实时把卷步骤记为 Skipped，而不是冒险删除具名卷。

## Considered Options

- `docker volume prune -f -a`：会连带删除未使用的具名卷，与「清理只回收可重建派生数据」的契约冲突，否决。
- 扫描后逐卷执行 `docker volume rm`：`docker volume ls` 没有「匿名/具名」过滤条件，靠卷名推断不可靠，且扫描与删除之间存在竞态；否决。
- 不提供卷清理，只展示占用：未使用匿名卷由 Docker 自身的判定兜底，是普遍存在的磁盘占用来源；否决「不提供」。

## Consequences

- 卷删除不可恢复；确认文案必须明示匿名卷范围与不可恢复性。
- 永远不要加 `-a` / `--all`，也不要换成 `docker system prune --volumes`（范围更宽）。护栏测试会断言这一点。
- 旧 daemon 上卷步骤记为 Skipped 而非 Failed：缓存清理的结论不被未执行的可选步骤污染，维护历史中能看到跳过原因。
- `docker system df` 的 Volumes 行包含具名卷，展示时必须注明口径，避免被读成「这些都会被回收」。
