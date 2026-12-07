import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { buildEnvironmentLabels } from "../constants";
import {
  compareBuildEnvironmentSnapshots,
  type ArchivedBuildEnvironmentSnapshot,
} from "../buildEnvironmentHistory";
import type { BuildEnvironmentHistoryState } from "../hooks/useBuildEnvironmentHistory";
import { formatBytes, formatHomePath } from "../utils/format";
import { Notice } from "./ui";

const selectClass = "select-control";
const time = (value: number) => new Date(value).toLocaleString();

export function BuildEnvironmentSnapshotHistory({
  state,
  homeDirectory,
}: {
  state: BuildEnvironmentHistoryState;
  homeDirectory: string | null;
}) {
  const [selection, setSelection] = useState<{ environment: string; before: string | null; after: string | null } | null>(null);
  const data = state.history;
  const snapshots = data?.snapshots ?? [];
  const explicit = selection?.environment === state.environment ? selection : null;
  const beforeId = explicit ? explicit.before : snapshots[1]?.id;
  const afterId = explicit ? explicit.after : snapshots[0]?.id;
  const before = snapshots.find((snapshot) => snapshot.id === beforeId);
  const after = snapshots.find((snapshot) => snapshot.id === afterId);

  useEffect(() => {
    setSelection(null);
  }, [state.environment]);

  return (
    <div className="grid gap-4" aria-label="构建环境快照对比">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">每个构建环境观察项保留最近 20 份快照；只在同来源、两份观察均完整时比较路径占用与清单。</p>
        <Button variant="outline" disabled={state.busy} onClick={() => void state.refresh()}>重新读取快照</Button>
      </div>
      {state.error ? <Notice title="构建环境历史读取失败" message={state.error} /> : null}
      {data?.warnings.map((warning) => <Notice key={warning} title="部分历史无法读取" message={warning} />)}
      {state.busy ? <p role="status" className="text-sm text-muted-foreground">正在读取构建环境历史…</p> : null}
      {!state.available.length ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">尚未启用任何构建环境。请在设置中启用 Xcode 或 Gradle。</p> : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="filter-label">构建环境
              <select
                className={selectClass}
                onChange={(event) => state.setEnvironment(event.target.value as typeof state.environment)}
                value={state.environment}
              >
                {state.available.map((id) => <option key={id} value={id}>{buildEnvironmentLabels[id]}</option>)}
              </select>
            </label>
            <SnapshotSelect label="之前" value={beforeId} snapshots={snapshots} onChange={(before) => setSelection({ environment: state.environment, before, after: afterId ?? null })} />
            <SnapshotSelect label="之后" value={afterId} snapshots={snapshots} onChange={(after) => setSelection({ environment: state.environment, before: beforeId ?? null, after })} />
          </div>
          {explicit && (!before || !after) && data ? <Notice title="关联快照不可用" message="至少一端快照未保存或已超出保留范围。" /> : null}
          {before && after ? <Comparison before={before} after={after} homeDirectory={homeDirectory} /> : !state.busy && data ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">{snapshots.length ? "再完成一轮扫描后，即可比较两次观察。" : "此构建环境尚无历史。完整扫描流程结束后会自动留存快照。"}</p> : null}
          {after ? <SnapshotDetails snapshot={after} homeDirectory={homeDirectory} /> : null}
          {before && before.id !== after?.id ? <SnapshotDetails snapshot={before} homeDirectory={homeDirectory} /> : null}
        </>
      )}
    </div>
  );
}

function SnapshotSelect({ label, value, snapshots, onChange }: {
  label: string;
  value: string | null | undefined;
  snapshots: ArchivedBuildEnvironmentSnapshot[];
  onChange: (id: string) => void;
}) {
  return <label className="filter-label">{label}<select className={selectClass} value={snapshots.some((snapshot) => snapshot.id === value) ? value! : ""} onChange={(event) => onChange(event.target.value)}><option value="" disabled>选择快照</option>{snapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{time(snapshot.capturedAt)} · {snapshot.complete ? "观察完整" : "观察不完整"}</option>)}</select></label>;
}

function Comparison({ before, after, homeDirectory }: {
  before: ArchivedBuildEnvironmentSnapshot;
  after: ArchivedBuildEnvironmentSnapshot;
  homeDirectory: string | null;
}) {
  const diff = compareBuildEnvironmentSnapshots(before, after);
  return <>
    {diff.issue ? <Notice title="观察差异无法判定" message={diff.issue} /> : null}
    <section className="overflow-hidden rounded-lg border bg-card" aria-label="路径占用变化">
      <div className="border-b p-4">
        <h3 className="text-sm font-semibold">路径占用变化</h3>
        <p className="mt-1 text-xs text-muted-foreground">仅完整测量计算差值；占用减少不等于实际释放空间。</p>
      </div>
      {diff.paths.map((path) => <div key={path.key} className="grid gap-1 border-b p-4 last:border-b-0">
        <p className="flex flex-wrap justify-between gap-2 text-sm"><strong>{path.label}</strong><span>{path.delta === null ? "无法计算变化" : `${path.delta > 0 ? "+" : path.delta < 0 ? "−" : ""}${formatBytes(Math.abs(path.delta))}`}</span></p>
        <code className="break-all text-xs text-muted-foreground">{formatHomePath(path.path, homeDirectory)}</code>
        <p className="text-xs text-muted-foreground">{path.before === null ? "未测得" : formatBytes(path.before)} → {path.after === null ? "未测得" : formatBytes(path.after)}</p>
      </div>)}
      {!diff.paths.length ? <p className="p-4 text-sm text-muted-foreground">两次观察均未提供路径测量。</p> : null}
    </section>
    <section className="overflow-hidden rounded-lg border bg-card" aria-label="清单变化">
      <div className="border-b p-4"><h3 className="text-sm font-semibold">清单变化</h3></div>
      {diff.inventories.map((inventory) => <div key={inventory.id} className="grid gap-1 border-b p-4 last:border-b-0">
        <p className="flex flex-wrap justify-between gap-2 text-sm"><strong>{inventory.label}</strong><span>{inventory.bytesDelta === null ? "无法计算占用变化" : `${inventory.bytesDelta > 0 ? "+" : inventory.bytesDelta < 0 ? "−" : ""}${formatBytes(Math.abs(inventory.bytesDelta))}`}</span></p>
        <p className="text-xs text-muted-foreground">条目 {inventory.beforeCount ?? "—"} → {inventory.afterCount ?? "—"}</p>
      </div>)}
      {!diff.inventories.length ? <p className="p-4 text-sm text-muted-foreground">两次观察均未提供清单。</p> : null}
    </section>
  </>;
}

function SnapshotDetails({ snapshot, homeDirectory }: { snapshot: ArchivedBuildEnvironmentSnapshot; homeDirectory: string | null }) {
  return <details className="rounded-lg border p-4">
    <summary className="cursor-pointer text-sm">观察详情 · {time(snapshot.capturedAt)} · {snapshot.paths.length} 条路径 · {snapshot.complete ? "观察完整" : "观察不完整"}</summary>
    <div className="mt-3 grid gap-3 text-xs text-muted-foreground">
      {snapshot.message ? <p className="break-words">{snapshot.message}</p> : null}
      <p>状态：{snapshot.status} · 来源：{snapshot.scopeKey ?? "无法核实"}</p>
      {snapshot.paths.map((path) => <div key={`${path.kind}:${path.path}`}>
        <p className="break-all text-foreground">{path.label} · {path.bytes === null ? "未测得" : formatBytes(path.bytes)}{path.complete ? "" : " · 不完整"}</p>
        <code className="break-all">{formatHomePath(path.path, homeDirectory)}</code>
      </div>)}
    </div>
  </details>;
}
