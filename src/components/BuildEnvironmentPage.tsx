import { useState } from "react";
import { ArrowSquareOut as ExternalLink, Copy } from "@phosphor-icons/react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { buildEnvironmentLabels, buildEnvironmentOrder, statusLabels } from "../constants";
import type { BuildEnvironmentsState } from "../hooks/useBuildEnvironments";
import type { ObservationCoverageItem } from "../observationCoverage";
import type {
  BuildEnvironmentEntry,
  BuildEnvironmentId,
  BuildEnvironmentInventory,
  BuildEnvironmentSnapshot,
  DiskUsage,
  PathInfo,
} from "../types";
import { formatBytes, formatCount, formatHomePath, formatHomePathsInText, displayMessage } from "../utils/format";
import { EmptyState, Notice, PageHeader, Panel, StatCard } from "./ui";
import { ObservationState } from "./ObservationState";

export function BuildEnvironmentPage({
  state,
  coverageItems,
  homeDirectory,
  onCopyPath,
  onOpenPath,
}: {
  state: BuildEnvironmentsState;
  coverageItems: Partial<Record<BuildEnvironmentId, ObservationCoverageItem>>;
  homeDirectory: string | null;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const enabled = buildEnvironmentOrder.filter((id) => state.enabled.includes(id));
  return (
    <main className="view-grid" aria-label="构建环境">
      <PageHeader
        title="构建环境"
        description="观察 Xcode 与 Gradle 的全局派生数据、缓存与清单。只读观察，不清理；清理将在安全动作层之后开放。"
        actions={
          <Button
            disabled={!enabled.length || state.scanningAll}
            onClick={() => void state.refreshEnabled()}
            type="button"
            variant="outline"
          >
            {state.scanningAll ? "正在扫描全部构建环境..." : "扫描全部构建环境"}
          </Button>
        }
      />
      <div className="tab-line" role="group" aria-label="构建环境">
        {enabled.map((id) => (
          <button
            aria-pressed={state.selected === id}
            key={id}
            onClick={() => state.select(id)}
            type="button"
          >
            {buildEnvironmentLabels[id]}
          </button>
        ))}
      </div>
      {!enabled.length ? (
        <Panel><EmptyState message="尚未启用任何构建环境。请在设置中启用 Xcode 或 Gradle。" /></Panel>
      ) : (
        <BuildEnvironmentDetail
          coverageItem={coverageItems[state.selected]}
          homeDirectory={homeDirectory}
          onCopyPath={onCopyPath}
          onOpenPath={onOpenPath}
          onRefresh={() => void state.refresh()}
          scanning={state.scanning.has(state.selected)}
          scanMeta={state.scanMeta}
          snapshot={state.selectedSnapshot}
          label={buildEnvironmentLabels[state.selected]}
        />
      )}
      {state.historyWarning ? <Notice title="构建环境历史提示" message={state.historyWarning} /> : null}
    </main>
  );
}

function BuildEnvironmentDetail({
  label,
  snapshot,
  coverageItem,
  scanMeta,
  scanning,
  onRefresh,
  homeDirectory,
  onCopyPath,
  onOpenPath,
}: {
  label: string;
  snapshot: BuildEnvironmentSnapshot | null;
  coverageItem: ObservationCoverageItem | undefined;
  scanMeta: string;
  scanning: boolean;
  onRefresh: () => void;
  homeDirectory: string | null;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <div className="manager-observation-strip">
        {coverageItem ? (
          <ObservationState
            extra={scanMeta ? <span className="text-xs text-muted-foreground">{scanMeta}</span> : null}
            item={coverageItem}
            live
            showNote={coverageItem.status !== "failed" && coverageItem.status !== "partial"}
            variant="strip"
          />
        ) : <span className="text-xs text-muted-foreground">{label}</span>}
        <Button className="manager-refresh" disabled={scanning} onClick={onRefresh} size="sm" type="button" variant="outline">
          {scanning ? "正在扫描..." : "刷新当前构建环境"}
        </Button>
      </div>

      {!snapshot ? (
        <Panel><EmptyState message={scanning ? `正在读取 ${label}...` : `尚未扫描 ${label}。刷新后显示路径、占用与清单。`} /></Panel>
      ) : (
        <>
          <Summary snapshot={snapshot} />
          {snapshot.problems ? <Notice title="读取提示" message={snapshot.problems} /> : null}
          {snapshot.failures.map((failure, index) => (
            <Notice key={`${failure.kind}:${index}`} title="补充检查失败" message={failure.message} />
          ))}
          <section className="grid gap-4" aria-label={`${label} 路径`}>
            <h2 className="text-sm font-medium">路径与占用</h2>
            <Card className="path-card" size="sm">
              <CardContent className="path-list">
                {snapshot.paths.length ? snapshot.paths.map((path) => (
                  <PathRow
                    homeDirectory={homeDirectory}
                    key={`${path.kind}:${path.path}`}
                    onCopyPath={onCopyPath}
                    onOpenPath={onOpenPath}
                    path={path}
                  />
                )) : <EmptyState message="未解析到路径" />}
              </CardContent>
            </Card>
          </section>
          {snapshot.inventories.map((inventory) => (
            <InventoryCard
              homeDirectory={homeDirectory}
              inventory={inventory}
              key={inventory.id}
              onCopyPath={onCopyPath}
              onOpenPath={onOpenPath}
            />
          ))}
        </>
      )}
    </div>
  );
}

function Summary({ snapshot }: { snapshot: BuildEnvironmentSnapshot }) {
  const measured = snapshot.paths.filter((path) => path.size.bytes !== null);
  const total = measured.reduce((sum, path) => sum + (path.size.bytes ?? 0), 0);
  const incomplete = measured.length !== snapshot.paths.length
    || snapshot.paths.some((path) => path.size.skipped > 0);
  const entryCount = snapshot.inventories.reduce((sum, inventory) => sum + inventory.entries.length, 0);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <StatCard label="目录占用合计" value={`${incomplete ? "≥ " : ""}${formatBytes(total)}`} />
      <StatCard label="观察路径" value={`${snapshot.paths.length} 项`} />
      <StatCard label="清单条目" value={`${formatCount(entryCount)} 项`} />
    </div>
  );
}

function PathRow({
  path,
  homeDirectory,
  onCopyPath,
  onOpenPath,
}: {
  path: PathInfo;
  homeDirectory: string | null;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const size = path.size;
  const sizeValue = size.status === "Ready" && size.human
    ? `${size.skipped > 0 ? "≥ " : ""}${size.human}`
    : null;
  return (
    <div className="path-row">
      <div className="path-row-head">
        <span className="path-row-label">{path.label}</span>
        {size.status !== "Ready" ? <span className="path-row-status" data-status={size.status}>{pathStatusLabel(size)}</span> : null}
        {sizeValue ? <strong className="path-row-size">{sizeValue}</strong> : null}
      </div>
      <div className="path-row-line">
        <code className="path-row-code" title={formatHomePath(path.path, homeDirectory)}>{formatHomePath(path.path, homeDirectory)}</code>
        <div className="path-row-actions">
          <Button aria-label={`复制 ${path.label}路径`} onClick={() => onCopyPath(path.path)} size="icon" type="button" variant="outline"><Copy /></Button>
          <Button aria-label={`打开 ${path.label}路径`} disabled={size.status === "Missing"} onClick={() => onOpenPath(path.path)} size="icon" type="button" variant="outline"><ExternalLink /></Button>
        </div>
      </div>
      <span className="path-row-meta">{`${formatCount(size.files)} 个文件 · ${formatCount(size.directories)} 个目录${size.skipped ? ` · 跳过 ${formatCount(size.skipped)}` : ""}`}</span>
      {size.message ? <p className="path-row-note">{formatHomePathsInText(displayMessage(size.message), homeDirectory)}</p> : null}
    </div>
  );
}

function InventoryCard({
  inventory,
  homeDirectory,
  onCopyPath,
  onOpenPath,
}: {
  inventory: BuildEnvironmentInventory;
  homeDirectory: string | null;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const [limit, setLimit] = useState(50);
  const entries = inventory.entries.slice(0, limit);
  return (
    <Card className="path-card" size="sm">
      <CardHeader className="path-card-head">
        <CardTitle className="text-sm" role="heading" aria-level={2}>{inventory.label}</CardTitle>
        <span className="path-card-count">{formatCount(inventory.entries.length)} 项{inventory.partial ? " · 不完整" : ""}</span>
      </CardHeader>
      <CardContent className="grid gap-2">
        {inventory.path ? <code className="break-all text-xs text-muted-foreground">{formatHomePath(inventory.path, homeDirectory)}</code> : null}
        {inventory.message ? <p className="text-xs text-muted-foreground">{formatHomePathsInText(inventory.message, homeDirectory)}</p> : null}
        {entries.length ? (
          <div className="grid gap-1">
            {entries.map((entry) => (
              <InventoryEntry
                entry={entry}
                homeDirectory={homeDirectory}
                key={`${entry.path}:${entry.name}`}
                onCopyPath={onCopyPath}
                onOpenPath={onOpenPath}
              />
            ))}
          </div>
        ) : <EmptyState message="清单为空" />}
        {inventory.entries.length > limit ? (
          <Button className="w-fit" onClick={() => setLimit(limit + 50)} size="sm" type="button" variant="outline">继续加载清单</Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InventoryEntry({
  entry,
  homeDirectory,
  onCopyPath,
  onOpenPath,
}: {
  entry: BuildEnvironmentEntry;
  homeDirectory: string | null;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const size = entry.size;
  const sizeText = size.status === "Ready" && size.human
    ? `${size.skipped > 0 ? "≥ " : ""}${size.human}`
    : size.status === "Pending"
      ? size.message ?? "未测量"
      : pathStatusLabel(size);
  return (
    <div className="grid gap-1 border-t py-2 text-xs first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="break-all">{entry.name}</strong>
        <span className="text-muted-foreground">{sizeText}</span>
      </div>
      {entry.detail ? <p className="text-muted-foreground">{entry.detail}</p> : null}
      {entry.path ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <code className="min-w-0 break-all text-muted-foreground">{formatHomePath(entry.path, homeDirectory)}</code>
          <Button aria-label={`复制 ${entry.name} 路径`} onClick={() => onCopyPath(entry.path)} size="icon" type="button" variant="outline"><Copy /></Button>
          <Button aria-label={`打开 ${entry.name} 路径`} disabled={size.status === "Missing"} onClick={() => onOpenPath(entry.path)} size="icon" type="button" variant="outline"><ExternalLink /></Button>
        </div>
      ) : null}
      {size.message && size.status !== "Pending" ? <p className="text-muted-foreground">{formatHomePathsInText(displayMessage(size.message), homeDirectory)}</p> : null}
    </div>
  );
}

function pathStatusLabel(size: DiskUsage) {
  if (size.status === "Missing") return "不存在";
  if (size.status === "Pending") return "等待测量";
  return statusLabels[size.status];
}
