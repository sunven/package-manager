import {
  ArrowUp,
  CaretRight,
  Copy,
  DotsThree,
  File,
  Folder,
  FolderOpen,
  HardDrives,
  Link,
  Square,
  Trash,
} from "@phosphor-icons/react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { lazy, Suspense, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Input } from "../../components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { diskRemovalLocked } from "../diskRemoval";
import {
  diskScanGroupLabels,
  diskScanKindLabels,
  diskScanPhaseLabels,
  diskScanSize as size,
  diskScanStatusLabels,
  type DiskScanView,
} from "../diskScan";
import type { DiskScanWorkflow } from "../diskScanWorkflow";
import { errorToString, formatBytes } from "../utils/format";
import { DiskRemovalButton, DiskRemovalPanel } from "./DiskRemovalPanel";
import { EmptyState, Notice, PageHeader, Panel, PanelHead } from "./ui";
import "../diskScan.css";

const DiskScanTreemap = lazy(() => import("./DiskScanTreemap"));

async function copyPath(path: string) {
  try {
    await writeText(path);
    toast.success("路径已复制");
  } catch (error) {
    toast.error(`复制失败：${errorToString(error)}`);
  }
}

export function DiskScanPage({ view, workflow }: { view: DiskScanView; workflow: DiskScanWorkflow }) {
  const { summary } = view;
  const locked = diskRemovalLocked(view.removal);
  const selectable = view.page?.entries.filter(workflow.canRemove) ?? [];
  const page = view.mode === "treemap" ? view.chart : view.page;
  const running = summary?.phase === "running";
  const allDisplayedSelected =
    selectable.length > 0 && selectable.every((entry) => view.selectedIds.includes(entry.id));

  useEffect(() => {
    workflow.setVisible(true);
    return () => workflow.setVisible(false);
  }, [workflow]);

  const parent = page?.ancestors[page.ancestors.length - 1];

  return (
    <main className="view-grid disk-scan-page hum-disk-page" data-view={view.mode}>
      <PageHeader title="磁盘扫描" description="从一个目录开始，逐层查看文件和子目录的占用。" />

      <Panel className="disk-scan-controls">
        <PanelHead title="扫描目录" />
        <form onSubmit={(event) => { event.preventDefault(); void workflow.start(); }}>
          <div className="disk-scan-inputs">
            <label className="sr-only" htmlFor="disk-scan-path">扫描目录</label>
            <Input
              autoComplete="off"
              className="font-mono"
              disabled={locked}
              id="disk-scan-path"
              onChange={(event) => workflow.setPath(event.target.value)}
              placeholder="/Users/… 或 ~/…"
              spellCheck={false}
              value={view.draftPath}
            />
            <Button
              className="hum-project-compact-btn"
              disabled={view.picking || locked}
              onClick={() => void workflow.choose()}
              size="sm"
              type="button"
              variant="outline"
            >
              <FolderOpen aria-hidden="true" />
              {view.picking ? "选择中…" : "选择目录"}
            </Button>
            <Button
              className="hum-project-action-btn"
              disabled={!view.loaded || !view.draftPath || view.starting || locked}
              size="sm"
              type="submit"
            >
              {view.starting ? "检查目录…" : summary ? "重新扫描" : "开始扫描"}
            </Button>
            {running ? (
              <Button
                className="hum-project-compact-btn"
                disabled={view.stopping || view.starting}
                onClick={() => void workflow.stop()}
                size="sm"
                type="button"
                variant="outline"
              >
                <Square aria-hidden="true" />
                {view.stopping ? "正在停止…" : "停止扫描"}
              </Button>
            ) : null}
          </div>
          <div className="disk-scan-scope-meta">
            <p className="disk-scan-hint">只读扫描，包含隐藏文件和目录。</p>
          </div>
        </form>
      </Panel>

      {view.error ? <Notice message={view.error} title="无法完成操作" /> : null}
      {(summary?.warning ?? view.warning) ? (
        <Notice message={(summary?.warning ?? view.warning)!} title="路径记忆提示" />
      ) : null}

      <DiskRemovalPanel removal={view.removal} workflow={workflow} />

      {summary ? (
        <>
          <Panel className="disk-scan-summary-panel">
            <section aria-label="本轮扫描记录" className="disk-scan-summary">
              <PanelHead
                action={(
                  <div className="disk-scan-record">
                    <span className="disk-scan-status-pill" data-phase={summary.phase} role="status">
                      {diskScanPhaseLabels[summary.phase]}
                    </span>
                    <time dateTime={new Date(summary.startedAt).toISOString()}>
                      {new Date(summary.startedAt).toLocaleString("zh-CN", { hour12: false })}
                    </time>
                  </div>
                )}
                title="本轮扫描记录"
              />
              <div className="disk-scan-root-strip">
                <p className="disk-scan-root" title={summary.rootPath}>{summary.rootPath}</p>
              </div>
              <dl className="disk-scan-metrics">
                <div className="disk-scan-stat">
                  <dt>已统计占用</dt>
                  <dd>
                    {summary.bytes === null
                      ? "—"
                      : `${summary.phase === "completed" ? "" : "≥ "}${formatBytes(summary.bytes)}`}
                  </dd>
                </div>
                <div className="disk-scan-stat">
                  <dt>已扫描条目</dt>
                  <dd>{summary.entries.toLocaleString("zh-CN")}</dd>
                </div>
                <div className="disk-scan-stat">
                  <dt>耗时</dt>
                  <dd>{(summary.elapsedMs / 1000).toFixed(1)} 秒</dd>
                </div>
              </dl>
              {summary.message || summary.errors > 0 || summary.excluded > 0 ? (
                <div className="disk-scan-summary-notes">
                  {summary.message ? (
                    <p className="disk-scan-diagnostic" role="status">{summary.message}</p>
                  ) : null}
                  {summary.errors > 0 || summary.excluded > 0 ? (
                    <p className="disk-scan-hint">
                      {summary.errors > 0 ? `${summary.errors.toLocaleString("zh-CN")} 处读取问题 · ` : ""}
                      {summary.excluded.toLocaleString("zh-CN")} 个主动排除条目（链接、其他磁盘或特殊条目）
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          </Panel>

          <Panel className="disk-scan-browser">
            <div className="disk-scan-result-head">
              <div className="disk-scan-browser-head">
                <Button
                  className="hum-project-compact-btn"
                  disabled={!parent || locked}
                  onClick={() => parent && workflow.enter(parent.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <ArrowUp aria-hidden="true" />
                  上一级
                </Button>
                <nav aria-label="目录路径" className="disk-scan-breadcrumbs">
                  {page ? (
                    <>
                      {page.ancestors.map((entry) => (
                        <span key={entry.id}>
                          <button
                            disabled={locked}
                            onClick={() => workflow.enter(entry.id)}
                            title={entry.path}
                            type="button"
                          >
                            {entry.name}
                          </button>
                          <CaretRight aria-hidden="true" />
                        </span>
                      ))}
                      <span aria-current="location" className="disk-scan-breadcrumb-current" title={page.directory.path}>
                        {page.directory.name}
                      </span>
                    </>
                  ) : (
                    <span>读取目录记录…</span>
                  )}
                </nav>
                {page ? <span className="disk-scan-directory-size">{size(page.directory)}</span> : null}
                {page && page.directory.id !== 0 ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        aria-label="当前目录操作"
                        className="hum-row-action"
                        disabled={locked}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <DotsThree aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={!workflow.canRemove(page.directory)}
                        onSelect={() => void workflow.prepareRemoval([page.directory.id])}
                      >
                        <Trash aria-hidden="true" />
                        将当前目录移到废纸篓
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>

              <div aria-label="结果展示方式" className="tab-line disk-scan-view-switch" role="group">
                <button
                  aria-pressed={view.mode === "list"}
                  disabled={locked}
                  onClick={() => workflow.setMode("list")}
                  type="button"
                >
                  列表
                </button>
                <button
                  aria-pressed={view.mode === "treemap"}
                  disabled={locked}
                  onClick={() => workflow.setMode("treemap")}
                  type="button"
                >
                  矩形树图
                </button>
              </div>
            </div>

            <div className="disk-removal-toolbar">
              {view.mode === "list" ? (
                <label className="disk-scan-select-all" htmlFor="disk-scan-select-all">
                  <Checkbox
                    aria-label="全选已显示"
                    checked={allDisplayedSelected}
                    disabled={!selectable.length || locked}
                    id="disk-scan-select-all"
                    onCheckedChange={(checked) => workflow.selectDisplayed(checked === true)}
                  />
                  <span>全选已显示</span>
                </label>
              ) : null}
              <span className="disk-scan-selected-count">已选 {view.selectedIds.length} 项</span>
              {view.mode === "treemap" ? (
                <Button
                  className="hum-project-compact-btn"
                  disabled={locked}
                  onClick={() => workflow.setMode("list")}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  到列表批量选择
                </Button>
              ) : null}
              <Button
                className="hum-project-compact-btn"
                disabled={!view.selectedIds.length || locked || running || view.starting || !!view.invalidated}
                onClick={() => void workflow.prepareRemoval(view.selectedIds)}
                size="sm"
                type="button"
                variant="outline"
              >
                <Trash aria-hidden="true" />
                移到废纸篓
              </Button>
              {running ? <span className="disk-scan-toolbar-note">扫描结束或停止后可移除</span> : null}
              {view.invalidated ? <span className="disk-scan-toolbar-note">旧记录仅供查看，请重新扫描</span> : null}
              {view.error && page ? (
                <Button
                  className="hum-project-compact-btn"
                  onClick={() => void workflow.refreshPage()}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  重试读取目录记录
                </Button>
              ) : null}
            </div>

            {view.mode === "list" && view.group !== "all" ? (
              <div className="disk-scan-group-filter">
                <span>
                  正在查看：{diskScanGroupLabels[view.group]}
                  {page ? ` · ${page.total.toLocaleString("zh-CN")} 项` : ""}
                </span>
                <Button
                  className="hum-project-compact-btn"
                  disabled={locked}
                  onClick={() => workflow.showGroup("all")}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  查看全部
                </Button>
              </div>
            ) : null}

            {view.mode === "treemap" && view.chart ? (
              <>
                {view.chart.directory.message ? (
                  <p className="disk-scan-directory-note">{view.chart.directory.message}</p>
                ) : null}
                <Suspense fallback={<EmptyState message="正在加载矩形树图…" />}>
                  <DiskScanTreemap
                    chart={view.chart}
                    disabled={locked}
                    key={`${view.chart.scanId}:${view.chart.directory.id}`}
                    onCopy={copyPath}
                    pending={view.chartPending}
                    workflow={workflow}
                  />
                </Suspense>
              </>
            ) : page ? (
              <>
                {page.directory.message ? (
                  <p className="disk-scan-directory-note">{page.directory.message}</p>
                ) : null}
                {page.entries.length ? (
                  <Table aria-label="目录内容" className="disk-scan-table">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="disk-scan-name-col">名称</TableHead>
                        <TableHead className="disk-scan-type-col">类型</TableHead>
                        <TableHead className="disk-scan-size-col">占用空间</TableHead>
                        <TableHead className="disk-scan-status-col">读取状态</TableHead>
                        <TableHead className="disk-scan-actions-col">
                          <span className="sr-only">操作</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {page.entries.map((entry) => {
                        const Icon =
                          entry.kind === "directory"
                            ? Folder
                            : entry.kind === "symlink"
                              ? Link
                              : entry.kind === "mount"
                                ? HardDrives
                                : File;
                        const checked = view.selectedIds.includes(entry.id);
                        return (
                          <TableRow data-state={checked ? "selected" : undefined} key={entry.id}>
                            <TableCell className="disk-scan-name">
                              <div className="disk-scan-name-row">
                                <Checkbox
                                  aria-label={`选择：${entry.name}`}
                                  checked={checked}
                                  disabled={!workflow.canRemove(entry)}
                                  onCheckedChange={() => workflow.toggleSelected(entry)}
                                  title={entry.removalReason ?? undefined}
                                />
                                <Icon aria-hidden="true" className="disk-scan-entry-icon" />
                                {entry.kind === "directory" ? (
                                  <button
                                    disabled={locked}
                                    onClick={() => workflow.enter(entry.id)}
                                    title={entry.path}
                                    type="button"
                                  >
                                    <span>{entry.name}</span>
                                    <CaretRight aria-hidden="true" className="disk-scan-entry-caret" />
                                  </button>
                                ) : (
                                  <span className="disk-scan-entry-label" title={entry.path}>
                                    {entry.name}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="disk-scan-type">{diskScanKindLabels[entry.kind]}</TableCell>
                            <TableCell className="disk-scan-size">{size(entry)}</TableCell>
                            <TableCell className="disk-scan-status" title={entry.message ?? undefined}>
                              <span className="disk-scan-entry-status" data-status={entry.status}>
                                {diskScanStatusLabels[entry.status]}
                              </span>
                              {entry.message ? <small>{entry.message}</small> : null}
                            </TableCell>
                            <TableCell className="disk-scan-copy">
                              <div>
                                <DiskRemovalButton entry={entry} icon workflow={workflow} />
                                <Button
                                  aria-label={`复制路径：${entry.name}`}
                                  className="hum-row-action"
                                  onClick={() => void copyPath(entry.path)}
                                  size="icon-xs"
                                  title="复制路径"
                                  type="button"
                                  variant="ghost"
                                >
                                  <Copy aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                ) : (
                  <EmptyState
                    message={
                      view.group !== "all"
                        ? "当前分组暂无条目，可查看全部目录内容。"
                        : page.directory.status === "complete"
                          ? "此目录为空。"
                          : page.directory.status === "partial"
                            ? "此目录尚无可展示的条目，读取结果不完整。"
                            : "此目录尚在扫描，已发现的条目会逐步显示。"
                    }
                  />
                )}
                <div className="disk-scan-list-footer">
                  <span>
                    已显示 {page.entries.length.toLocaleString("zh-CN")} /{" "}
                    {page.total.toLocaleString("zh-CN")} 个已发现条目
                  </span>
                  {page.entries.length < page.total ? (
                    <Button
                      className="hum-project-compact-btn"
                      disabled={view.loading || locked}
                      onClick={workflow.loadMore}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      继续显示 200 条
                    </Button>
                  ) : null}
                </div>
              </>
            ) : view.error ? (
              <div className="p-4">
                <Button onClick={() => void workflow.refreshPage()} size="sm" type="button" variant="outline">
                  重试读取目录记录
                </Button>
              </div>
            ) : (
              <EmptyState message="正在读取本轮目录记录…" />
            )}

            <div className="disk-scan-browser-foot">
              <p className="disk-scan-hint">
                每个目录独立去重硬链接，子项占用之和可能大于父目录。占用不等于可释放空间。磁盘内容变化后请重新扫描。
              </p>
            </div>
          </Panel>
        </>
      ) : (
        <Panel>
          <EmptyState
            message={
              view.lastPath
                ? "已恢复上次路径。点击开始扫描，读取本轮目录占用。"
                : "选择或输入一个目录，开始查看其中的占用。"
            }
          />
        </Panel>
      )}
    </main>
  );
}
