import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import {
  ArrowClockwise as RefreshCw,
  ArrowDown,
  ArrowSquareOut as ExternalLink,
  ArrowUp,
  CaretDown,
  CaretUpDown,
  ClockCounterClockwise,
  Copy,
  FolderOpen,
  Trash as Trash2,
  X,
} from "@phosphor-icons/react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { toast } from "sonner";
import {
  defaultSortDir,
  filterAndSortProjectData,
  projectName,
  type ProjectDataSort,
  type ProjectDataSortDir,
} from "../projectCleanup";
import type { ProjectDataKind } from "../types";
import type { ObservationCoverageItem } from "../observationCoverage";
import type {
  CleanupBatchView,
  ProjectCleanupCandidateView,
  ProjectCleanupView,
  ProjectCleanupWorkflow,
  WorkflowFailure,
  WorkflowOutcome,
} from "../projectCleanupWorkflow";
import {
  formatScanTime,
  latestRecordForDepth,
  otherDepthRecordCount,
  projectDelta,
  scanChangeCounts,
} from "../projectScanHistory";
import type { ProjectCleanupResult, ProjectScanRecord, UiMessage } from "../types";
import { formatBytes, formatCount, formatHomePath } from "../utils/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { Input } from "../../components/ui/input";
import { Skeleton } from "../../components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "../../components/ui/toggle-group";
import { ObservationState } from "./ObservationState";
import { EmptyState, PageHeader, Panel, PanelHead } from "./ui";
import { ProjectScanHistoryDialog } from "./ProjectScanHistoryDialog";

export function ProjectCleanupPage({
  homeDirectory,
  view,
  workflow,
  coverageItem,
  onShowHistory,
}: {
  homeDirectory: string | null;
  view: ProjectCleanupView;
  workflow: ProjectCleanupWorkflow;
  coverageItem: ObservationCoverageItem;
  onShowHistory?: (recordId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ProjectDataSort>("size");
  const [sortDir, setSortDir] = useState<ProjectDataSortDir>("desc");
  const [kind, setKind] = useState<ProjectDataKind>("RustTarget");
  const [message, setMessage] = useState<UiMessage | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [depthDraft, setDepthDraft] = useState(String(view.settings.maxDepth));
  useEffect(() => {
    setDepthDraft(String(view.settings.maxDepth));
  }, [view.settings.activePresetId, view.settings.maxDepth]);
  useEffect(() => {
    setHistoryOpen(false);
  }, [view.settings.activePresetId]);
  const depthChanged = depthDraft !== String(view.settings.maxDepth);
  const draftDepth = Number(depthDraft);
  const depthValid = depthDraft.trim() !== "" && Number.isInteger(draftDepth) && draftDepth >= 0 && draftDepth <= 32;
  const candidates = view.scan.session?.candidates ?? [];
  const activePreset = view.settings.presets.find(
    (preset) => preset.id === view.settings.activePresetId,
  ) ?? null;
  const activePresetRecords = activePreset
    ? view.history.byPreset[activePreset.id] ?? []
    : [];
  const latestAtDepth = activePreset
    ? latestRecordForDepth(activePresetRecords, view.settings.maxDepth)
    : null;
  const otherDepthCount = activePreset
    ? otherDepthRecordCount(activePresetRecords, view.settings.maxDepth)
    : 0;
  const rustTotal = useMemo(
    () => candidates.filter((candidate) => candidate.kind === "RustTarget").length,
    [candidates],
  );
  const nodeTotal = useMemo(
    () => candidates.filter((candidate) => candidate.kind === "NodeModules").length,
    [candidates],
  );
  const mavenTotal = useMemo(
    () => candidates.filter((candidate) => candidate.kind === "MavenTarget").length,
    [candidates],
  );
  const visibleCandidates = useMemo(
    () => filterAndSortProjectData(candidates, query, sort, kind, sortDir),
    [candidates, kind, query, sort, sortDir],
  );
  const runningCandidateIds = useMemo(() => {
    const ids = new Set<string>();
    if (view.batch?.phase === "running") {
      for (const item of view.batch.candidates) {
        if (item.state.kind === "running") ids.add(item.candidateId);
      }
    }
    return ids;
  }, [view.batch]);
  const selectableVisibleIds = visibleCandidates
    .filter((candidate) => candidate.cleanability.kind === "cleanable")
    .map((candidate) => candidate.candidateId);
  const noVisibleEligibleCandidates = visibleCandidates.length > 0 && selectableVisibleIds.length === 0;
  const allVisibleSelected = selectableVisibleIds.length > 0
    && visibleCandidates.every((candidate) =>
      candidate.cleanability.kind !== "cleanable" || candidate.selected,
    );
  const settingsBusy = view.settings.phase === "loading";
  const scanBusy = view.scan.phase === "discovering" || view.scan.phase === "measuring" || view.scan.phase === "stopping";
  const batchRunning = view.batch?.phase === "running";
  const workflowFailure = view.settings.failure ?? view.scan.failure;
  const displayedMessage = message ?? (workflowFailure ? failureMessage(workflowFailure) : null);

  const cycleSort = (key: ProjectDataSort) => {
    if (key === sort) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSort(key);
      setSortDir(defaultSortDir(key));
    }
  };

  const report = useCallback((outcome: WorkflowOutcome<unknown>, title: string) => {
    if (outcome.kind === "failed") {
      setMessage({ tone: "bad", title, message: outcome.failure.message });
    } else if (outcome.kind === "invalid") {
      setMessage({ tone: "bad", title, message: outcome.message });
    }
  }, []);

  const copyPath = useCallback(async (path: string) => {
    try {
      await writeText(path);
      toast.success("路径已复制");
    } catch (error) {
      setMessage({ tone: "bad", title: "复制路径失败", message: errorText(error) });
    }
  }, []);

  const saveDepth = async () => {
    if (!depthChanged || !depthValid) return;
    setMessage(null);
    report(await workflow.setMaxDepth(draftDepth), "无法更新扫描深度");
  };

  return (
    <main className="view-grid hum-project-page">
      <PageHeader
        title="项目清理"
        description="递归扫描根目录下的 Rust target、Maven target 与 Node node_modules，确认后执行清理"
      />
      {displayedMessage ? (
        <Alert variant="destructive">
          <AlertTitle>{displayedMessage.title}</AlertTitle>
          <AlertDescription>{displayedMessage.message}</AlertDescription>
        </Alert>
      ) : null}
      {view.history.warning ? (
        <Alert>
          <AlertTitle>扫描记录不可用</AlertTitle>
          <AlertDescription>{view.history.warning}。扫描和清理仍可正常使用。</AlertDescription>
        </Alert>
      ) : null}
      {view.history.recordWarning ? (
        <Alert>
          <AlertTitle>本次扫描记录未保存</AlertTitle>
          <AlertDescription>{view.history.recordWarning}。扫描结果和清理不受影响；下次扫描会重新记录。</AlertDescription>
        </Alert>
      ) : null}

      <Panel className="hum-project-scope">
        <PanelHead
          action={
            <div className="hum-project-head-actions">
              <Button
                className="hum-project-compact-btn"
                disabled={!view.settings.rootId || scanBusy || batchRunning}
                onClick={() => void workflow.openRoot().then((outcome) => report(outcome, "打开扫描根目录失败"))}
                size="sm"
                type="button"
                variant="outline"
              >
                <ExternalLink data-icon="inline-start" />
                打开根目录
              </Button>
              <Button
                className="hum-project-compact-btn"
                disabled={settingsBusy || scanBusy || Boolean(view.batch)}
                onClick={() => void workflow.chooseRoot().then((outcome) => report(outcome, "无法选择扫描根目录"))}
                size="sm"
                type="button"
                variant="outline"
              >
                <FolderOpen data-icon="inline-start" />
                添加目录预设
              </Button>
              {view.settings.activePresetId ? (
                <Button
                  aria-label="移除当前预设（不删除目录）"
                  className="hum-project-compact-btn"
                  disabled={settingsBusy || scanBusy || Boolean(view.batch)}
                  onClick={() => void workflow.removePreset(view.settings.activePresetId!).then((outcome) => report(outcome, "无法移除目录预设"))}
                  size="sm"
                  title="移除当前预设（不删除目录）"
                  type="button"
                  variant="outline"
                >
                  移除预设
                </Button>
              ) : null}
            </div>
          }
          title="扫描范围"
        />
        <div className="hum-project-scope-form">
          {view.settings.phase === "loading" ? (
            <Skeleton className="h-9 min-w-0 flex-1" />
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="选择扫描根目录"
                  className="hum-project-root-select min-w-0 flex-1 justify-between font-normal"
                  disabled={settingsBusy || scanBusy || Boolean(view.batch) || !view.settings.presets.length}
                  id="project-cleanup-root"
                  title={view.settings.rootPath ? `${view.settings.rootPath}（切换预设后需重新扫描）` : undefined}
                  type="button"
                  variant="outline"
                >
                  <span className="truncate font-mono text-xs">
                    {view.settings.rootPath ? formatHomePath(view.settings.rootPath, homeDirectory) : "尚未选择"}
                  </span>
                  <CaretDown aria-hidden="true" className="shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-72 max-w-[calc(100dvi-2rem)]">
                <DropdownMenuRadioGroup
                  value={view.settings.activePresetId ?? ""}
                  onValueChange={(id) => void workflow.selectPreset(id).then((outcome) => report(outcome, "无法切换目录预设"))}
                >
                  {view.settings.presets.map((preset) => {
                    const latest = latestRecordForDepth(view.history.byPreset[preset.id] ?? [], preset.maxDepth);
                    return (
                      <DropdownMenuRadioItem
                        aria-label={`${formatHomePath(preset.path, homeDirectory)} · 深度 ${preset.maxDepth} ${presetHistoryLabel(view.history, latest)}`}
                        key={preset.id}
                        value={preset.id}
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-normal">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="break-all font-mono text-xs font-medium text-foreground">
                              {formatHomePath(preset.path, homeDirectory)}
                            </span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                              深度 {preset.maxDepth}
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground">{presetHistoryLabel(view.history, latest)}</span>
                        </div>
                      </DropdownMenuRadioItem>
                    );
                  })}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <label className="hum-project-depth-field" htmlFor="project-cleanup-depth">
            <span className="shrink-0 text-xs text-muted-foreground">深度</span>
            <Input
              aria-describedby="project-cleanup-depth-range"
              aria-invalid={!depthValid}
              className="hum-project-depth-input"
              disabled={!view.settings.activePresetId || settingsBusy || scanBusy || Boolean(view.batch)}
              id="project-cleanup-depth"
              max={32}
              min={0}
              onChange={(event) => setDepthDraft(event.currentTarget.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void saveDepth(); }}
              title="0 到 32 的整数；0 只检查根目录，每增加 1 多检查一层子目录"
              type="number"
              value={depthDraft}
            />
          </label>
          {depthChanged ? (
            <Button
              className="hum-project-action-btn shrink-0"
              disabled={!depthValid || settingsBusy || scanBusy || Boolean(view.batch)}
              onClick={() => void saveDepth()}
              size="sm"
              type="button"
              variant="outline"
            >
              保存深度
            </Button>
          ) : null}
          {scanBusy ? (
            <Button
              className="hum-project-action-btn shrink-0"
              disabled={Boolean(view.batch) || view.scan.phase === "stopping"}
              onClick={() => report(workflow.requestScanStop(), "无法取消扫描")}
              size="sm"
              type="button"
              variant="outline"
            >
              <X data-icon="inline-start" />
              {view.scan.phase === "stopping" ? "正在停止" : "取消扫描"}
            </Button>
          ) : null}
          <Button
            className="hum-project-action-btn shrink-0"
            disabled={settingsBusy || depthChanged || !view.settings.rootId || scanBusy || Boolean(view.batch)}
            onClick={() => void workflow.startScan().then((outcome) => report(outcome, "项目派生数据扫描失败"))}
            size="sm"
            type="button"
          >
            <RefreshCw data-icon="inline-start" />
            扫描项目目录
          </Button>
        </div>

        <p
          className={depthChanged && depthValid ? "hum-project-depth-hint" : "sr-only"}
          id="project-cleanup-depth-range"
        >
          扫描深度为 0 到 32 的整数；0 只检查根目录，每增加 1 多检查一层子目录
        </p>
        {!depthValid ? (
          <p className="hum-project-depth-error" role="alert">
            请输入 0 到 32 之间的整数，再保存深度
          </p>
        ) : null}
        {view.settings.rootMessage ? (
          <div className="px-4 pb-3">
            <Alert>
              <AlertTitle>扫描目录不可用</AlertTitle>
              <AlertDescription>{view.settings.rootMessage}。目录恢复后可重新选择此预设验证。</AlertDescription>
            </Alert>
          </div>
        ) : null}

        <div className="hum-project-scope-meta">
          <ObservationState item={coverageItem} showNote={false} variant="strip" />
          {activePreset ? (
            <ProjectScanSummary
              depth={view.settings.maxDepth}
              history={view.history}
              latest={latestAtDepth}
              onOpen={() => setHistoryOpen(true)}
              otherDepthCount={otherDepthCount}
            />
          ) : null}
        </div>
      </Panel>

      <ProjectDataScanNotice view={view} />

      <Panel className="hum-project-results overflow-hidden">
        <PanelHead
          action={<span className="hum-project-count">{formatCount(visibleCandidates.length)} 项</span>}
          title="扫描结果"
        />
        <dl className="hum-project-totals">
          <div className="hum-project-stat">
            <dt>已验证</dt>
            <dd>{formatBytes(view.totals.verifiedBytes)}</dd>
          </div>
          <div className="hum-project-stat">
            <dt>待复核 {formatCount(view.totals.reviewCount)} 项</dt>
            <dd>{formatBytes(view.totals.reviewBytes)}</dd>
          </div>
          <div className="hum-project-stat" data-highlighted={view.totals.selectedCount > 0 ? "true" : undefined}>
            <dt>已选择 {formatCount(view.totals.selectedCount)} 项</dt>
            <dd>{formatBytes(view.totals.selectedBytes)}</dd>
          </div>
          <div className="hum-project-stat">
            <dt>本轮已清理</dt>
            <dd>{formatBytes(view.totals.cleanedBytes)}</dd>
          </div>
        </dl>

        <div className="hum-project-toolbar">
          <ToggleGroup
            aria-label="候选类型"
            className="hum-project-kind-group"
            onValueChange={(value) => {
              if (value === "RustTarget" || value === "MavenTarget" || value === "NodeModules") setKind(value);
            }}
            type="single"
            value={kind}
          >
            <ToggleGroupItem value="RustTarget">
              Rust target
              <span className="hum-project-kind-count">{formatCount(rustTotal)}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="MavenTarget">
              Maven target
              <span className="hum-project-kind-count">{formatCount(mavenTotal)}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="NodeModules">
              Node node_modules
              <span className="hum-project-kind-count">{formatCount(nodeTotal)}</span>
            </ToggleGroupItem>
          </ToggleGroup>

          <div className="hum-project-result-tools">
            <Input
              aria-label="搜索项目或目录路径"
              className="hum-project-search"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="搜索项目或路径"
              type="search"
              value={query}
            />
            <Button
              aria-describedby={noVisibleEligibleCandidates ? "project-cleanup-selection-status" : undefined}
              className="hum-project-compact-btn"
              disabled={!selectableVisibleIds.length || allVisibleSelected || Boolean(view.batch)}
              onClick={() => report(workflow.setSelected(selectableVisibleIds, true), "无法选择可清理候选")}
              size="sm"
              type="button"
              variant="outline"
            >
              全选可清理
            </Button>
            {view.totals.selectedCount > 0 ? (
              <Button
                className="hum-project-compact-btn"
                disabled={Boolean(view.batch) || view.scan.phase === "stopping"}
                onClick={() => report(workflow.clearSelection(), "无法清空选择")}
                size="sm"
                type="button"
                variant="outline"
              >
                取消选择
              </Button>
            ) : null}
            <Button
              className="hum-project-compact-btn"
              disabled={!view.totals.selectedCount || Boolean(view.batch)}
              onClick={() => report(
                workflow.prepareCleanupBatch(
                  filterAndSortProjectData(candidates, "", sort, "all", sortDir)
                    .filter((candidate) => candidate.selected)
                    .map((candidate) => candidate.candidateId),
                ),
                "无法准备清理批次",
              )}
              size="sm"
              type="button"
              variant="destructive"
            >
              <Trash2 data-icon="inline-start" />
              清理 {formatCount(view.totals.selectedCount)} 项
            </Button>
          </div>
          {noVisibleEligibleCandidates ? (
            <p className="basis-full text-xs text-muted-foreground" id="project-cleanup-selection-status" role="status">
              当前筛选中没有可清理项，请查看各行状态及原因
            </p>
          ) : null}
        </div>

        {view.scan.phase === "discovering" && !view.scan.session ? (
          <div className="grid gap-2 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : visibleCandidates.length ? (
          <Table className="hum-project-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="hum-project-check-col">
                  <Checkbox
                    aria-describedby={noVisibleEligibleCandidates ? "project-cleanup-selection-status" : undefined}
                    aria-label="选择当前可见的可清理项"
                    checked={allVisibleSelected}
                    disabled={!selectableVisibleIds.length || Boolean(view.batch)}
                    onCheckedChange={(checked) => {
                      report(
                        workflow.setSelected(selectableVisibleIds, checked === true),
                        "无法更新选择",
                      );
                    }}
                  />
                </TableHead>
                <TableHead
                  aria-sort={sort === "path" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  className="hum-project-path-col"
                >
                  <button
                    aria-label="按路径排序"
                    className="hum-sort"
                    data-active={sort === "path"}
                    onClick={() => cycleSort("path")}
                    type="button"
                  >
                    项目与路径
                    <SortDirIcon active={sort === "path"} dir={sortDir} />
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sort === "size" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  className="hum-project-size-col"
                >
                  <button
                    aria-label="按占用排序"
                    className="hum-sort hum-sort-end"
                    data-active={sort === "size"}
                    onClick={() => cycleSort("size")}
                    type="button"
                  >
                    占用
                    <SortDirIcon active={sort === "size"} dir={sortDir} />
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sort === "modified" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  className="hum-project-modified-col"
                >
                  <button
                    aria-label="按最近修改时间排序"
                    className="hum-sort"
                    data-active={sort === "modified"}
                    onClick={() => cycleSort("modified")}
                    type="button"
                  >
                    最近修改
                    <SortDirIcon active={sort === "modified"} dir={sortDir} />
                  </button>
                </TableHead>
                <TableHead className="hum-project-status-col">状态</TableHead>
                <TableHead className="hum-project-actions-col">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleCandidates.map((candidate) => (
                <ProjectDataRow
                  active={runningCandidateIds.has(candidate.candidateId)}
                  batch={view.batch}
                  candidate={candidate}
                  copyPath={copyPath}
                  homeDirectory={homeDirectory}
                  key={candidate.candidateId}
                  report={report}
                  scanStopped={view.scan.phase === "stopped" || view.scan.phase === "stopping"}
                  workflow={workflow}
                />
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            message={
              query
                ? "没有匹配的项目派生数据，请调整搜索词或切换目录类型"
                : view.scan.session
                  ? kind === "RustTarget"
                    ? "扫描范围内没有发现 Rust target"
                    : kind === "MavenTarget"
                      ? "扫描范围内没有发现 Maven target"
                      : "扫描范围内没有发现 Node node_modules"
                  : "添加或选择目录预设后，点击「扫描项目目录」"
            }
          />
        )}
      </Panel>

      {activePreset ? (
        <ProjectScanHistoryDialog
          homeDirectory={homeDirectory}
          onCopyPath={(path) => void copyPath(path)}
          onOpenChange={setHistoryOpen}
          open={historyOpen}
          presetDepth={view.settings.maxDepth}
          presetPath={activePreset.path}
          records={activePresetRecords}
          warning={view.history.warning}
        />
      ) : null}

      <ProjectCleanupDialog
        batch={view.batch}
        homeDirectory={homeDirectory}
        onShowHistory={onShowHistory}
        report={report}
        workflow={workflow}
      />
    </main>
  );
}

function ProjectScanSummary({
  depth,
  history,
  latest,
  onOpen,
  otherDepthCount,
}: {
  depth: number;
  history: ProjectCleanupView["history"];
  latest: ProjectScanRecord | null;
  onOpen: () => void;
  otherDepthCount: number;
}) {
  const loading = history.phase === "idle" || history.phase === "loading";
  const unavailable = history.phase === "failed" || Boolean(history.warning);
  const changes = latest ? scanChangeCounts(latest) : null;
  const delta = latest ? projectDelta(latest) : null;
  let text: string;
  if (loading) {
    text = "正在读取扫描记录…";
  } else if (unavailable) {
    text = "扫描记录不可用";
  } else if (!latest) {
    text = `当前深度（${depth}）尚未扫描${otherDepthCount ? `；该预设其他深度有 ${otherDepthCount} 条记录` : ""}`;
  } else {
    const parts = [
      `上次扫描 ${formatScanTime(latest.finishedAt)}`,
      `深度 ${latest.maxDepth}`,
      `项目 ${latest.projects.total}`,
      `候选 ${latest.candidates.total}`,
    ];
    if (latest.measurement === "stopped") parts.push("测量已取消");
    if (!latest.discovery.complete) {
      parts.push(`发现不完整（跳过 ${latest.discovery.skipped} 个目录），未比较`);
    } else if (latest.changes) {
      if (changes && (changes.added > 0 || changes.removed > 0)) {
        parts.push(`较基线 +${changes.added}/−${changes.removed} 候选`);
      } else {
        parts.push("较基线候选无变化");
      }
      if (delta) parts.push(`项目 ${delta > 0 ? "+" : ""}${delta}`);
      if (latest.baseline) parts.push(`基线 ${formatScanTime(latest.baseline.finishedAt)}`);
    } else if (latest.baseline) {
      parts.push("本次记录未比较变化");
    } else {
      parts.push("首次可比较扫描，暂无基线");
    }
    text = parts.join("，");
  }
  return (
    <div className="hum-project-history-strip">
      <span className="flex min-w-0 items-center gap-1.5">
        <ClockCounterClockwise aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="min-w-0 break-words tabular-nums">{text}</span>
      </span>
      <button
        className="hum-project-history-link"
        disabled={loading}
        onClick={onOpen}
        type="button"
      >
        查看扫描记录
      </button>
    </div>
  );
}

function presetHistoryLabel(
  history: ProjectCleanupView["history"],
  latest: ProjectScanRecord | null,
) {
  if (history.phase === "idle" || history.phase === "loading") return "正在读取扫描记录…";
  if (history.phase === "failed" || history.warning) return "扫描记录不可用";
  if (!latest) return "当前深度未扫描";
  const changes = latest.changes
    ? latest.changes.added.length || latest.changes.removed.length
      ? `，+${latest.changes.added.length}/−${latest.changes.removed.length}`
      : "，候选无变化"
    : latest.discovery.complete
      ? latest.baseline
        ? "，未比较"
        : ""
      : "，发现不完整";
  return `上次扫描 ${formatScanTime(latest.finishedAt)}，项目 ${latest.projects.total}，候选 ${latest.candidates.total}${changes}`;
}

function ProjectDataScanNotice({ view }: { view: ProjectCleanupView }) {
  if (view.scan.phase === "stopping") {
    return <Alert><AlertTitle>正在停止扫描</AlertTitle><AlertDescription>正在等待目录读取和扫描记录保存结束。</AlertDescription></Alert>;
  }
  if (view.scan.failure && (view.scan.phase === "discovering" || view.scan.phase === "measuring")) {
    return <Alert variant="destructive"><AlertTitle>停止扫描失败</AlertTitle><AlertDescription>{view.scan.failure.message}</AlertDescription></Alert>;
  }
  if (view.scan.phase === "stopped") {
    return (
      <Alert>
        <AlertTitle>扫描已取消</AlertTitle>
        <AlertDescription>目录读取已停止，已完成的占用测量予以保留；当前结果可能不完整。</AlertDescription>
      </Alert>
    );
  }
  if (view.scan.pendingMeasurements > 0) {
    return (
      <Alert>
        <AlertTitle>正在测量项目目录</AlertTitle>
        <AlertDescription>还有 {view.scan.pendingMeasurements} 项等待完成。</AlertDescription>
      </Alert>
    );
  }
  const session = view.scan.session;
  if (!session) return null;
  const first = session.errors[0];
  const hasRustCandidates = session.candidates.some(
    (candidate) => candidate.kind === "RustTarget",
  );
  const hasMavenCandidates = session.candidates.some(
    (candidate) => candidate.kind === "MavenTarget",
  );
  const notices: ReactNode[] = [];
  if (session.status === "Partial") {
    notices.push(
      <Alert key="partial">
        <AlertTitle>扫描部分完成</AlertTitle>
        <AlertDescription>
          已跳过 {session.skipped} 个无法读取的目录{first ? `；${first.path}：${first.message}` : ""}。
        </AlertDescription>
      </Alert>,
    );
  }
  if (!session.cargoAvailable && hasRustCandidates) {
    notices.push(
      <Alert key="cargo">
        <AlertTitle>Cargo 不可用</AlertTitle>
        <AlertDescription>{session.cargoMessage ?? "Rust target 不可清理；其他类型不受影响。"}</AlertDescription>
      </Alert>,
    );
  }
  if (!session.mavenAvailable && hasMavenCandidates) {
    notices.push(
      <Alert key="maven">
        <AlertTitle>Maven 不可用</AlertTitle>
        <AlertDescription>{session.mavenMessage ?? "Maven target 不可清理；其他类型不受影响。"}</AlertDescription>
      </Alert>,
    );
  }
  if (!notices.length) return null;
  return (
    <div className={notices.length > 1 ? "grid gap-2 md:grid-cols-2" : "grid gap-2"}>
      {notices}
    </div>
  );
}

function SortDirIcon({ active, dir }: { active: boolean; dir: ProjectDataSortDir }) {
  if (!active) return <CaretUpDown aria-hidden="true" className="opacity-60" />;
  return dir === "asc"
    ? <ArrowUp aria-hidden="true" />
    : <ArrowDown aria-hidden="true" />;
}

function ProjectDataRow({
  active,
  batch,
  candidate,
  copyPath,
  homeDirectory,
  report,
  scanStopped,
  workflow,
}: {
  active: boolean;
  batch: CleanupBatchView | null;
  candidate: ProjectCleanupCandidateView;
  copyPath: (path: string) => Promise<void>;
  homeDirectory: string | null;
  report: (outcome: WorkflowOutcome<unknown>, title: string) => void;
  scanStopped: boolean;
  workflow: ProjectCleanupWorkflow;
}) {
  const selectable = candidate.cleanability.kind === "cleanable";
  const displayName = rowProjectName(candidate);
  const formattedPath = formatHomePath(candidate.directoryPath, homeDirectory);
  const blockedReason = candidateCleanabilityMessage(candidate, scanStopped);
  const blockedReasonId = `project-candidate-${encodeURIComponent(candidate.candidateId)}-eligibility`;

  return (
    <TableRow data-state={candidate.selected ? "selected" : undefined}>
      <TableCell className="hum-project-check-col">
        <Checkbox
          aria-describedby={!selectable ? blockedReasonId : undefined}
          aria-label={`选择 ${displayName}`}
          checked={candidate.selected}
          disabled={!selectable || Boolean(batch)}
          onCheckedChange={(checked) => report(
            workflow.setSelected([candidate.candidateId], checked === true),
            "无法更新选择",
          )}
        />
      </TableCell>
      <TableCell className="hum-project-path-cell">
        <span className="hum-project-name" title={displayName}>{displayName}</span>
        <span className="hum-project-path" title={candidate.directoryPath}>{formattedPath}</span>
      </TableCell>
      <TableCell className="hum-project-size-cell">
        {measurementSize(candidate)}
      </TableCell>
      <TableCell className="hum-project-modified-cell">
        {formatModified(candidate.measurement.latestModifiedMs)}
      </TableCell>
      <TableCell className="hum-project-status-cell">
        <CandidateStatusBadge active={active} candidate={candidate} />
        {blockedReason ? (
          <p className="hum-project-blocked-reason" id={blockedReasonId}>
            {blockedReason}
          </p>
        ) : null}
      </TableCell>
      <TableCell className="hum-project-actions-col">
        <div className="hum-project-row-actions">
          <RowActionButton
            label={`复制 ${candidateDirectoryName(candidate)} 路径`}
            onClick={() => void copyPath(candidate.directoryPath)}
          >
            <Copy />
          </RowActionButton>
          <RowActionButton
            label="打开项目目录"
            onClick={() => void workflow.openCandidate(candidate.candidateId, "Project").then(
              (outcome) => report(outcome, "打开项目目录失败"),
            )}
          >
            <FolderOpen />
          </RowActionButton>
          <RowActionButton
            disabled={candidate.measurement.status === "Missing"}
            label={`打开 ${candidateDirectoryName(candidate)} 目录`}
            onClick={() => void workflow.openCandidate(candidate.candidateId, "Directory").then(
              (outcome) => report(outcome, "打开项目派生数据目录失败"),
            )}
          >
            <ExternalLink />
          </RowActionButton>
        </div>
      </TableCell>
    </TableRow>
  );
}

function RowActionButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      className="hum-row-action"
      disabled={disabled}
      onClick={onClick}
      size="icon-xs"
      title={label}
      type="button"
      variant="ghost"
    >
      {children}
    </Button>
  );
}

function candidateCleanabilityMessage(candidate: ProjectCleanupCandidateView, scanStopped: boolean): string | null {
  if (candidate.cleanability.kind === "cleanable") return null;
  if (candidate.cleanability.kind === "measuring") return scanStopped ? "目录占用尚未测量，重新扫描后可选择清理。" : "正在测量目录占用，完成后可选择清理。";
  if (candidate.cleanability.kind === "requires-rescan") return "该候选已尝试清理；重新扫描后才能再次选择。";

  if (candidate.cleanability.reason === "identity-not-verified") {
    if (candidate.status === "Symlink") return candidate.message ? `目标是符号链接，未验证实际目录身份。${candidate.message}` : "目标是符号链接，未验证实际目录身份。";
    if (candidate.status === "NotDirectory") return candidate.message ? `目标不是目录，无法清理。${candidate.message}` : "目标不是目录，无法清理。";
    return candidate.message ? `目录身份尚未验证；请重新扫描复核。${candidate.message}` : "目录身份尚未验证；请重新扫描复核。";
  }

  if (candidate.cleanability.reason === "directory-footprint-incomplete") {
    const evidence = candidate.measurement.message
      ? `${candidate.measurement.message}。`
      : candidate.measurement.skipped > 0
        ? `仍有 ${candidate.measurement.skipped} 项未能测量。`
        : "目录占用尚未完整测量。";
    return `${evidence}完整测量后才能选择；可刷新扫描重试。`;
  }

  const tool = candidate.kind === "RustTarget" ? "Cargo" : "Maven";
  const target = candidate.kind === "RustTarget" ? "Rust target" : "Maven target";
  return `${target} 清理需要可用的 ${tool}；请安装或恢复 ${tool} 后重新扫描。`;
}

function CandidateStatusBadge({
  active,
  candidate,
}: {
  active: boolean;
  candidate: ProjectCleanupCandidateView;
}) {
  if (active) {
    return (
      <Badge className="status-badge" data-status="Pending" variant="secondary">
        清理中
      </Badge>
    );
  }
  if (candidate.cleanup.kind === "attempted" && candidate.cleanup.outcome.kind === "effect-failed") {
    return (
      <Badge title={candidate.cleanup.outcome.failure.message} variant="destructive">
        调用失败
      </Badge>
    );
  }
  if (candidate.cleanup.kind === "attempted" && candidate.cleanup.outcome.kind === "result") {
    const cleanupResult = candidate.cleanup.outcome.result;
    const labels: Record<ProjectCleanupResult["status"], string> = {
      Succeeded: "已清理",
      PartiallyCompleted: "部分完成",
      Failed: "清理失败",
      Skipped: "已不存在",
      Rejected: "已拒绝",
    };
    if (cleanupResult.status === "Succeeded") {
      return (
        <Badge className="status-badge" data-status="Ready" title={cleanupResult.message ?? undefined}>
          {labels[cleanupResult.status]}
        </Badge>
      );
    }
    return (
      <Badge
        title={cleanupResult.message ?? undefined}
        variant={cleanupResult.status === "Skipped" ? "outline" : "destructive"}
      >
        {labels[cleanupResult.status]}
      </Badge>
    );
  }
  if (
    candidate.cleanability.kind === "blocked"
    && candidate.cleanability.reason === "identity-not-verified"
  ) {
    const labels = {
      Symlink: "符号链接",
      NotDirectory: "不是目录",
      Unrecognized: "待复核",
      Ready: "可清理",
    };
    return (
      <Badge className="tone-review" title={candidate.message ?? undefined} variant="outline">
        {labels[candidate.status]}
      </Badge>
    );
  }
  if (candidate.cleanability.kind === "measuring") {
    return (
      <Badge className="status-badge" data-status="Pending" variant="secondary">
        测量中
      </Badge>
    );
  }
  if (
    candidate.cleanability.kind === "blocked"
    && candidate.cleanability.reason === "directory-footprint-incomplete"
    && candidate.measurement.status === "Partial"
  ) {
    return <Badge title={candidate.measurement.message ?? undefined} variant="destructive">测量不完整</Badge>;
  }
  if (
    candidate.cleanability.kind === "blocked"
    && candidate.cleanability.reason === "directory-footprint-incomplete"
  ) {
    return <Badge title={candidate.measurement.message ?? undefined} variant="destructive">不可测量</Badge>;
  }
  if (
    candidate.cleanability.kind === "blocked"
    && candidate.cleanability.reason === "cleanup-mechanism-unavailable"
  ) {
    return (
      <Badge className="tone-review" variant="outline">
        {candidate.kind === "RustTarget" ? "Cargo 不可用" : "Maven 不可用"}
      </Badge>
    );
  }
  if (candidate.cleanability.kind === "cleanable") {
    return <span className="hum-project-ready">可清理</span>;
  }
  return <Badge className="tone-review" variant="outline">需要重新扫描</Badge>;
}

function ProjectCleanupDialog({
  batch,
  homeDirectory,
  report,
  workflow,
  onShowHistory,
}: {
  batch: CleanupBatchView | null;
  homeDirectory: string | null;
  report: (outcome: WorkflowOutcome<unknown>, title: string) => void;
  workflow: ProjectCleanupWorkflow;
  onShowHistory?: (recordId: string) => void;
}) {
  const [batchHistory, setBatchHistory] = useState<{ id: string; warning: string | null } | null>(null);
  const candidates = batch?.candidates ?? [];
  const rustCount = candidates.filter((candidate) => candidate.kind === "RustTarget").length;
  const mavenCount = candidates.filter((candidate) => candidate.kind === "MavenTarget").length;
  const nodeCount = candidates.length - rustCount - mavenCount;
  const candidateSummary = [
    rustCount ? `${rustCount} 个 Rust target` : null,
    mavenCount ? `${mavenCount} 个 Maven target` : null,
    nodeCount ? `${nodeCount} 个 Node node_modules` : null,
  ].filter(Boolean).join("、");
  const failed = candidates.filter((candidate) => {
    if (candidate.state.kind !== "finished") return false;
    return candidate.state.outcome.kind === "effect-failed"
      || !["Succeeded", "Skipped"].includes(candidate.state.outcome.result.status);
  }).length;

  const runCleanup = async () => {
    setBatchHistory(null);
    const outcome = await workflow.runCleanupBatch();
    report(outcome, "项目清理失败");
    if (outcome.kind !== "succeeded") return;
    const summary = outcome.value;
    if (summary.historyId || summary.historyWarning) {
      setBatchHistory({ id: summary.historyId ?? "", warning: summary.historyWarning });
    }
    if (summary.finish === "stopped") {
      toast.warning("项目清理已停止", {
        description: `已处理 ${summary.completedCount}/${summary.totalCount} 项`,
      });
    } else if (summary.failedCount === 0) {
      toast.success("项目清理完成", {
        description: `已清理目录占用 ${formatBytes(summary.cleanedBytes)}`,
      });
    } else {
      toast.warning("项目清理部分完成", {
        description: `已处理 ${summary.completedCount}/${summary.totalCount} 项`,
      });
    }
  };

  return (
    <AlertDialog open={Boolean(batch)} onOpenChange={(open) => {
      if (!open) report(workflow.closeCleanupBatch(), "无法关闭清理批次");
    }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {batch?.phase === "result"
              ? "项目清理结果"
              : batch?.phase === "running"
                ? "正在清理项目目录"
                : "确认项目清理"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {batch?.phase === "result"
              ? `已处理 ${batch.completedCount}/${candidates.length} 项，已清理目录占用 ${formatBytes(batch.cleanedBytes)}。`
              : batch?.phase === "running"
                ? `正在处理第 ${Math.min(batch.completedCount + 1, candidates.length)}/${candidates.length} 项。停止清理会等待当前项完成，其余项不再开始。`
                : `将永久清理 ${candidateSummary}，目录占用 ${formatBytes(batch?.selectedBytes ?? 0)}。`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {batch?.phase === "result" && batchHistory ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {batchHistory.warning ? <p className="text-muted-foreground">维护历史未完整保存：{batchHistory.warning}</p> : null}
            {batchHistory.id && onShowHistory ? (
              <Button
                className="hum-project-compact-btn"
                onClick={() => { workflow.closeCleanupBatch(); onShowHistory(batchHistory.id); }}
                size="sm"
                type="button"
                variant="outline"
              >
                已保存到维护历史
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="hum-project-batch-list">
          {candidates.map((candidate) => {
            const outcome = candidate.state.kind === "finished" ? candidate.state.outcome : null;
            const result = outcome?.kind === "result" ? outcome.result : null;
            const error = outcome?.kind === "effect-failed" ? outcome.failure.message : null;
            const stopped = candidate.state.kind === "stopped";
            return (
              <div className="hum-project-batch-item" key={candidate.candidateId}>
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{rowProjectName(candidate)}</span>
                    <Badge variant="outline">{candidateTypeLabel(candidate)}</Badge>
                  </div>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {result ? formatBytes(result.cleanedBytes) : formatBytes(candidate.beforeBytes)}
                  </span>
                </div>
                <span className="truncate font-mono text-xs text-muted-foreground" title={candidate.directoryPath}>
                  {formatHomePath(candidate.directoryPath, homeDirectory)}
                </span>
                {error ? <span className="text-xs text-destructive">{error}</span> : null}
                {stopped ? <span className="text-xs text-muted-foreground">未执行</span> : null}
              </div>
            );
          })}
        </div>

        {batch?.phase === "confirmation" ? (
          <Alert>
            <AlertTitle>清理不可撤销</AlertTitle>
            <AlertDescription>{cleanupWarning(rustCount, mavenCount, nodeCount)}</AlertDescription>
          </Alert>
        ) : null}
        {batch?.phase === "result" && failed > 0 ? (
          <Alert variant="destructive">
            <AlertTitle>{failed} 项未完整清理</AlertTitle>
            <AlertDescription>行内状态保留到下次扫描，可打开项目检查后再处理。</AlertDescription>
          </Alert>
        ) : null}

        <AlertDialogFooter>
          {batch?.phase === "result" ? (
            <AlertDialogCancel asChild>
              <Button
                onClick={() => report(workflow.closeCleanupBatch(), "无法关闭清理批次")}
                type="button"
                variant="outline"
              >
                关闭
              </Button>
            </AlertDialogCancel>
          ) : batch?.phase === "running" ? (
            <Button
              disabled={batch.stopRequested}
              onClick={() => report(workflow.requestCleanupStop(), "无法停止清理批次")}
              type="button"
              variant="outline"
            >
              {batch.stopRequested ? "等待当前项完成" : "完成当前项后停止"}
            </Button>
          ) : (
            <>
              <AlertDialogCancel asChild>
                <Button
                  onClick={() => report(workflow.closeCleanupBatch(), "无法取消清理批次")}
                  type="button"
                  variant="outline"
                >
                  取消
                </Button>
              </AlertDialogCancel>
              <AlertDialogAction asChild>
                <Button
                  onClick={(event) => {
                    event.preventDefault();
                    void runCleanup();
                  }}
                  type="button"
                  variant="destructive"
                >
                  <Trash2 data-icon="inline-start" />
                  清理选中项
                </Button>
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function candidateDirectoryName(candidate: Pick<ProjectCleanupCandidateView, "kind">) {
  return candidate.kind === "NodeModules" ? "node_modules" : "target";
}

function candidateTypeLabel(candidate: Pick<ProjectCleanupCandidateView, "kind">) {
  if (candidate.kind === "RustTarget") return "Rust target";
  if (candidate.kind === "MavenTarget") return "Maven target";
  return "Node node_modules";
}

function rowProjectName(candidate: Pick<ProjectCleanupCandidateView, "kind" | "projectPath">) {
  if (candidate.kind === "RustTarget") {
    const parts = candidate.projectPath.split(/[\\/]/).filter(Boolean);
    if (parts.length >= 2 && parts[parts.length - 1] === "src-tauri") {
      return parts[parts.length - 2];
    }
  }
  return projectName(candidate.projectPath);
}

function cleanupWarning(rustCount: number, mavenCount: number, nodeCount: number) {
  const recovery = [
    rustCount ? "Rust target 需要重新构建" : null,
    mavenCount ? "Maven target 需要重新构建" : null,
    nodeCount ? "Node node_modules 需要重新安装依赖" : null,
  ].filter(Boolean).join("；");
  return `${recovery}。目录不会进入废纸篓，正在运行的构建、开发或测试任务可能受影响。`;
}

function measurementSize(candidate: ProjectCleanupCandidateView) {
  const measurement = candidate.measurement;
  if (candidate.status === "Symlink" || candidate.status === "NotDirectory") return "—";
  if (measurement.status === "Pending") return "测量中";
  if (measurement.bytes === null) return "—";
  const formatted = formatBytes(measurement.bytes);
  return measurement.status === "Partial" ? `≥ ${formatted}` : formatted;
}

const modifiedFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function formatModified(milliseconds: number | null) {
  if (milliseconds === null) return "—";
  return modifiedFormatter.format(new Date(milliseconds));
}

function failureMessage(failure: WorkflowFailure): UiMessage {
  const titles: Record<WorkflowFailure["operation"], string> = {
    settings: "无法读取项目清理设置",
    root: "无法选择扫描根目录",
    scan: "项目派生数据扫描失败",
    measure: "项目派生数据测量失败",
    clean: "项目清理失败",
    open: "打开项目路径失败",
  };
  return { tone: "bad", title: titles[failure.operation], message: failure.message };
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
