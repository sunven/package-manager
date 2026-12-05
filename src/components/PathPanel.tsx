import { ArrowSquareOut as ExternalLink, Copy, Info, Trash as Trash2 } from "@phosphor-icons/react";
import { statusLabels } from "../constants";
import type { HomebrewMaintenance, ManagerSnapshot, PathInfo } from "../types";
import type { MaintenanceRequest } from "../state";
import { cleanupCopyForPath, cleanupReady, hasCleanupPlan } from "../cleanupCopy";
import { displayMessage, formatCount, formatHomePath, formatHomePathsInText, pathLabel, trimTail } from "../utils/format";
import { EmptyState, TextButton } from "./ui";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../../components/ui/tooltip";

const npmPathNotes: Partial<Record<PathInfo["kind"], string>> = {
  Cache: "npm 缓存已包含 npx 缓存；总占用只统计 npm 缓存，避免重复计算。",
};

export function PathPanel({
  homeDirectory,
  manager,
  onCopyCleanupCommand,
  onCopyPath,
  onRequestCacheCleanup,
  onOpenPath,
  pendingMaintenance,
  pendingHomebrewCleanup,
  scanning,
}: {
  homeDirectory: string | null;
  manager: ManagerSnapshot | null;
  onCopyCleanupCommand: () => void;
  onCopyPath: (path: string) => void;
  onRequestCacheCleanup: () => void;
  onOpenPath: (path: string) => void;
  pendingMaintenance: MaintenanceRequest | null;
  pendingHomebrewCleanup: boolean;
  scanning: boolean;
}) {
  if (!manager) {
    return (
      <Card size="sm" className="path-card">
        <EmptyState message={scanning ? "正在扫描路径..." : "尚未扫描，扫描后显示缓存与存储路径"} />
      </Card>
    );
  }

  const paths = manager.paths;
  const cleanupAvailable = hasCleanupPlan(manager.id);
  const cleanupBlockReason = scanning
    ? "管理器正在扫描；扫描完成后可准备清理。"
    : manager.status === "Missing"
      ? `${manager.label} 尚未安装，无法执行清理。`
      : manager.status === "Failed"
        ? manager.unsupportedReason ?? "管理器状态不可用；请刷新并核对状态后重试。"
        : manager.id === "Homebrew" && manager.homebrew?.cleanup.status !== "Ready"
          ? manager.homebrew?.cleanup.message ?? "清理预演尚未就绪；预演完成后可执行清理。"
          : null;

  return (
    <TooltipProvider>
    <div className="flex flex-col gap-4">
      {manager.id === "Homebrew" ? (
        <HomebrewCleanupCard
          cleanupReady={cleanupReady(manager) && !scanning}
          cleanupBlockReason={cleanupBlockReason}
          homeDirectory={homeDirectory}
          maintenance={manager.homebrew}
          onCopyCleanupCommand={onCopyCleanupCommand}
          onRequestCacheCleanup={onRequestCacheCleanup}
          pending={pendingHomebrewCleanup}
          pendingCleanup={pendingMaintenance?.kind === "cleanupCache" && pendingMaintenance.managerId === "Homebrew"}
        />
      ) : null}
      <Card size="sm" className="path-card">
        <CardHeader className="path-card-head">
          <CardTitle className="text-sm" role="heading" aria-level={2}>路径与缓存</CardTitle>
          <span className="path-card-count">{formatCount(paths.length)} 项</span>
        </CardHeader>
        <CardContent className="path-list">
          {paths.length ? paths.map((path) => (
            <PathRow
              cleanupAvailable={cleanupAvailable}
              cleanupBlockReason={cleanupBlockReason}
              homeDirectory={homeDirectory}
              key={`${path.kind}-${path.path}`}
              managerId={manager.id}
              note={manager.id === "Npm" ? npmPathNotes[path.kind] : undefined}
              onCopyPath={onCopyPath}
              onOpenPath={onOpenPath}
              onRequestCacheCleanup={onRequestCacheCleanup}
              path={path}
              pendingMaintenance={pendingMaintenance}
            />
          )) : <EmptyState message="未解析到缓存或存储路径" />}
        </CardContent>
      </Card>
    </div>
    </TooltipProvider>
  );
}

function PathRow({
  cleanupAvailable,
  cleanupBlockReason,
  homeDirectory,
  managerId,
  note,
  onCopyPath,
  onOpenPath,
  onRequestCacheCleanup,
  path,
  pendingMaintenance,
}: {
  cleanupAvailable: boolean;
  cleanupBlockReason: string | null;
  homeDirectory: string | null;
  managerId: ManagerSnapshot["id"];
  note?: string;
  onCopyPath: (path: string) => void;
  onOpenPath: (path: string) => void;
  onRequestCacheCleanup: () => void;
  path: PathInfo;
  pendingMaintenance: MaintenanceRequest | null;
}) {
  const size = path.size;
  const label = pathLabel(path.label);
  const sizeValue = size.status === "Ready" ? (size.human ? `${size.skipped > 0 ? "≥ " : ""}${size.human}` : null) : null;
  const meta = size.status === "Pending"
    ? "等待占用扫描"
    : `${formatCount(size.files)} 个文件 · ${formatCount(size.directories)} 个目录${size.skipped ? ` · 跳过 ${formatCount(size.skipped)}` : ""}`;
  const cleanupCopy = cleanupAvailable ? cleanupCopyForPath(managerId, path.kind) : null;
  const pendingCleanup = pendingMaintenance?.kind === "cleanupCache" && pendingMaintenance.managerId === managerId;
  const cleanupBlockId = `cleanup-block-${managerId.toLowerCase()}-${path.kind.toLowerCase()}`;

  return (
    <div className="path-row">
      <div className="path-row-head">
        <span className="path-row-label">
          {label}
          {note ? <PathNoteTooltip label={`${label}说明`} note={note} /> : null}
        </span>
        {size.status !== "Ready" ? <span className="path-row-status" data-status={size.status}>{statusLabels[size.status]}</span> : null}
        {sizeValue ? <strong className="path-row-size">{sizeValue}</strong> : null}
      </div>
      <div className="path-row-line">
        <code className="path-row-code" title={formatHomePath(path.path, homeDirectory)}>{formatHomePath(path.path, homeDirectory)}</code>
        <div className="path-row-actions">
          <PathAction label={`复制 ${label}路径`} onClick={() => onCopyPath(path.path)}>
            <Copy />
          </PathAction>
          <PathAction disabled={size.status === "Missing"} label={`打开 ${label}路径`} onClick={() => onOpenPath(path.path)}>
            <ExternalLink />
          </PathAction>
          {cleanupCopy ? (
            <PathAction
              ariaDescribedBy={cleanupBlockReason ? cleanupBlockId : undefined}
              disabled={pendingCleanup || Boolean(cleanupBlockReason)}
              label={pendingCleanup ? "清理中" : cleanupCopy.action}
              onClick={onRequestCacheCleanup}
            >
              <Trash2 />
            </PathAction>
          ) : null}
        </div>
      </div>
      <span className="path-row-meta">{meta}</span>
      {cleanupCopy && cleanupBlockReason ? <p className="path-row-note" id={cleanupBlockId}>{cleanupBlockReason}</p> : null}
      {size.message ? <p className="path-row-note">{formatHomePathsInText(displayMessage(size.message), homeDirectory)}</p> : null}
    </div>
  );
}

function PathAction({
  ariaDescribedBy,
  children,
  disabled,
  label,
  onClick,
}: {
  ariaDescribedBy?: string;
  children: React.ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-describedby={ariaDescribedBy}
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
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function PathNoteTooltip({ label, note }: { label: string; note: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} className="hum-note-action" size="icon-xs" type="button" variant="ghost">
          <Info />
        </Button>
      </TooltipTrigger>
      <TooltipContent align="start">
        {note}
      </TooltipContent>
    </Tooltip>
  );
}

function HomebrewCleanupCard({
  cleanupReady,
  cleanupBlockReason,
  homeDirectory,
  maintenance,
  onCopyCleanupCommand,
  onRequestCacheCleanup,
  pending,
  pendingCleanup,
}: {
  cleanupReady: boolean;
  cleanupBlockReason: string | null;
  homeDirectory: string | null;
  maintenance: HomebrewMaintenance | null;
  onCopyCleanupCommand: () => void;
  onRequestCacheCleanup: () => void;
  pending: boolean;
  pendingCleanup: boolean;
}) {
  if (!maintenance) return null;

  const cleanup = maintenance.cleanup;
  const status = pending && cleanup.status === "Pending" ? "Pending" : cleanup.status;

  return (
    <Card size="sm" className="path-card">
      <CardHeader className="path-card-head">
        <div className="min-w-0">
          <CardTitle className="text-sm">清理预演</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">仅预览，不会删除文件</p>
        </div>
        <span className="path-row-status" data-status={status}>{statusLabels[status]}</span>
      </CardHeader>
      <CardContent className="path-cleanup-body">
        <code className="terminal-code block truncate px-2 py-1 text-xs text-muted-foreground">{formatHomePathsInText(cleanup.command.preview, homeDirectory)}</code>
        <CleanupBody cleanup={cleanup} homeDirectory={homeDirectory} />
        <div className="path-cleanup-actions">
          <Button
            aria-describedby={!cleanupReady ? "homebrew-cleanup-block" : undefined}
            disabled={pendingCleanup || !cleanupReady}
            onClick={onRequestCacheCleanup}
            size="sm"
            type="button"
            variant="outline"
          >
            <Trash2 data-icon="inline-start" />
            {pendingCleanup ? "清理中" : "执行 Homebrew 清理"}
          </Button>
          <TextButton onClick={onCopyCleanupCommand}>
            <Copy data-icon="inline-start" />
            复制预演命令
          </TextButton>
        </div>
        {!cleanupReady ? <p className="path-row-note" id="homebrew-cleanup-block">{cleanupBlockReason ?? "清理预演尚未就绪。"}</p> : null}
      </CardContent>
    </Card>
  );
}

function CleanupBody({ cleanup, homeDirectory }: { cleanup: HomebrewMaintenance["cleanup"]; homeDirectory: string | null }) {
  if (cleanup.status === "Ready") {
    return cleanup.rawOutput ? (
      <pre className="terminal-code max-h-28 overflow-auto p-2 text-xs leading-5">{formatHomePathsInText(trimTail(cleanup.rawOutput, 10), homeDirectory)}</pre>
    ) : (
      <p className="path-row-note">清理预演已完成，没有输出。</p>
    );
  }

  if (cleanup.status === "Failed") {
    return (
      <>
        <p className="path-row-note">{formatHomePathsInText(displayMessage(cleanup.message ?? "清理预演失败"), homeDirectory)}</p>
        {cleanup.rawOutput ? <pre className="terminal-code max-h-28 overflow-auto p-2 text-xs leading-5">{formatHomePathsInText(trimTail(cleanup.rawOutput, 10), homeDirectory)}</pre> : null}
      </>
    );
  }

  return <p className="path-row-note">清理预演正在后台加载，以便 Homebrew 页签先快速显示。</p>;
}
