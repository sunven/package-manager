import { Trash } from "@phosphor-icons/react";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "../../components/ui/alert-dialog";
import { Button } from "../../components/ui/button";
import { diskRemovalLabels, type DiskRemovalView } from "../diskRemoval";
import type { DiskScanEntry } from "../diskScan";
import type { DiskScanWorkflow } from "../diskScanWorkflow";
import { Notice, Panel, PanelHead } from "./ui";

export function DiskRemovalButton({ entry, workflow, icon = false }: { entry: DiskScanEntry; workflow: DiskScanWorkflow; icon?: boolean }) {
  return (
    <Button
      aria-label={`移到废纸篓：${entry.name}`}
      className={icon ? "hum-row-action" : "hum-project-compact-btn"}
      disabled={!workflow.canRemove(entry)}
      onClick={() => void workflow.prepareRemoval([entry.id])}
      size={icon ? "icon-xs" : "sm"}
      title={entry.removalReason ?? "移到废纸篓"}
      type="button"
      variant={icon ? "ghost" : "outline"}
    >
      <Trash aria-hidden="true" />
      {!icon && "移到废纸篓"}
    </Button>
  );
}

export function DiskRemovalPanel({ removal, workflow }: { removal: DiskRemovalView; workflow: DiskScanWorkflow }) {
  const { plan, results, phase } = removal;
  const moved = results.filter((item) => item.status === "moved").length;
  const failed = results.filter((item) => item.status === "failed").length;
  const skipped = results.length - moved - failed;
  const byId = new Map(results.map((item) => [item.id, item]));
  const hasDirectory = Boolean(plan?.targets.some((target) => target.directory));
  const hasPartial = Boolean(plan?.targets.some((target) => target.partial));

  return (
    <>
      <AlertDialog open={phase === "confirming"} onOpenChange={(open) => { if (!open) void workflow.cancelRemoval(); }}>
        <AlertDialogContent className="disk-removal-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>将 {plan?.targets.length ?? 0} 项移到废纸篓？</AlertDialogTitle>
            <AlertDialogDescription>清空废纸篓前可通过系统恢复；本次操作不代表磁盘空间立即释放。</AlertDialogDescription>
          </AlertDialogHeader>

          {hasDirectory || hasPartial ? (
            <Alert variant={hasPartial ? "destructive" : "default"}>
              <AlertTitle>{hasPartial ? "包含未扫描完整的目录" : "目录将整体移入废纸篓"}</AlertTitle>
              <AlertDescription>
                {hasDirectory ? "目录会连同全部内容移入，包含扫描后新增的文件。" : ""}
                {hasDirectory && hasPartial ? " " : ""}
                {hasPartial ? "部分目录尚未扫描完整，操作包含未扫描到的内容，占用统计不完整。" : ""}
              </AlertDescription>
            </Alert>
          ) : null}

          <ul className="disk-removal-targets">
            {plan?.targets.map((target) => (
              <li key={target.id}>
                <strong>{target.name}{target.directory ? "（整个目录）" : ""}</strong>
                <p className="disk-removal-target-path">{target.path}</p>
              </li>
            ))}
          </ul>

          {removal.error ? (
            <Alert variant="destructive">
              <AlertTitle>操作失败</AlertTitle>
              <AlertDescription>{removal.error}</AlertDescription>
            </Alert>
          ) : null}

          <AlertDialogFooter>
            <Button disabled={removal.cancelling} onClick={() => void workflow.cancelRemoval()} type="button" variant="outline">
              取消
            </Button>
            <Button disabled={removal.cancelling} onClick={() => void workflow.confirmRemoval()} type="button" variant="destructive">
              移到废纸篓
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {phase === "preparing" ? (
        <Alert>
          <AlertTitle>准备移除确认</AlertTitle>
          <AlertDescription role="status">正在准备移除确认…</AlertDescription>
        </Alert>
      ) : null}

      {phase === "done" && !plan && removal.error ? <Notice message={removal.error} title="无法准备移除" /> : null}

      {plan && (phase === "running" || phase === "done") ? (
        <Panel className="disk-removal-result">
          <PanelHead
            action={(
              <div className="disk-removal-result-actions">
                <span className="disk-removal-progress" role="status">
                  已处理 {results.length} / {plan.targets.length} 项
                </span>
                {phase === "running" ? (
                  <Button
                    className="hum-project-compact-btn"
                    disabled={removal.stopping}
                    onClick={() => void workflow.stopRemoval()}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {removal.stopping ? "等待当前项完成…" : "完成当前项后停止"}
                  </Button>
                ) : null}
              </div>
            )}
            title={phase === "running" ? "正在移到废纸篓" : "移除结果"}
          />
          <div className="disk-removal-result-body">
            <p className="disk-removal-summary-line">
              已移入 {moved} · 跳过 {skipped} · 失败 {failed}
              {phase === "done" && ` · ${removal.error ? "结果未确认" : "未执行"} ${plan.targets.length - results.length}`}
            </p>
            {removal.currentPath ? <p className="disk-removal-current">{removal.currentPath}</p> : null}
            {removal.error ? (
              <Alert variant="destructive">
                <AlertTitle>执行异常</AlertTitle>
                <AlertDescription>{removal.error}</AlertDescription>
              </Alert>
            ) : null}
            {removal.followup ? <p className="disk-removal-followup" role="status">{removal.followup}</p> : null}
            {removal.historyWarning ? (
              <Alert>
                <AlertTitle>维护历史提示</AlertTitle>
                <AlertDescription>{removal.historyWarning}</AlertDescription>
              </Alert>
            ) : null}
            <details className="disk-removal-details">
              <summary>查看逐项结果</summary>
              <ul className="disk-removal-targets">
                {plan.targets.map((target) => {
                  const item = byId.get(target.id);
                  return (
                    <li key={target.id}>
                      <strong>
                        {target.name} · {item ? diskRemovalLabels[item.status] : phase === "running" ? "待处理" : removal.error ? "结果未确认" : "未执行"}
                      </strong>
                      <p className="disk-removal-target-path">{target.path}</p>
                      {item?.message ? <p>{item.message}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </details>
          </div>
        </Panel>
      ) : null}
    </>
  );
}
