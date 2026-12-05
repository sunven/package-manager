import { useEffect, useRef, useState } from "react";
import { DotsSixVertical } from "@phosphor-icons/react";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/utils/combine";
import { attachClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge";
import { extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge";
import { managerLabels } from "../constants";
import type { DisplayStatus, ManagerId, ManagerSnapshot } from "../types";
import { Checkbox } from "../../components/ui/checkbox";
import { Button } from "../../components/ui/button";
import { AppUpdatePanel, type AppUpdatePanelProps } from "./AppUpdatePanel";
import { PageHeader, Panel, PanelHead, StatusBadge } from "./ui";

export function SettingsPage({
  appUpdate,
  enabledManagers,
  lockedManager,
  managerOrder,
  managerSnapshots,
  onReorderManagers,
  onSetManagerEnabled,
  onSortManagers,
  scanningManagers,
}: {
  appUpdate: AppUpdatePanelProps;
  enabledManagers: ManagerId[];
  lockedManager?: ManagerId | null;
  managerOrder: ManagerId[];
  managerSnapshots: Partial<Record<ManagerId, ManagerSnapshot>>;
  onReorderManagers: (source: ManagerId, target: ManagerId, placeAfter: boolean) => void;
  onSetManagerEnabled: (managerId: ManagerId, enabled: boolean) => void;
  onSortManagers: () => void;
  scanningManagers: Set<ManagerId>;
}) {
  const enabledSet = new Set(enabledManagers);

  function enableAllManagers() {
    for (const managerId of managerOrder) {
      if (!enabledSet.has(managerId)) onSetManagerEnabled(managerId, true);
    }
  }

  return (
    <main className="view-grid hum-settings-page">
      <PageHeader
        title="设置"
        description="选择要显示和扫描的包管理器，不会安装或卸载它们。拖动卡片可调整顺序，至少保留一个已启用管理器。"
      />
      <p className="sr-only" id="manager-settings-help">选择要显示和扫描的包管理器，不会安装或卸载它们。拖动卡片可调整顺序，至少保留一个已启用管理器。</p>
      <Panel className="hum-settings-managers overflow-hidden">
        <PanelHead
          action={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                disabled={enabledManagers.length === managerOrder.length}
                onClick={enableAllManagers}
                size="sm"
                type="button"
                variant="outline"
              >
                全选
              </Button>
              <Button onClick={onSortManagers} size="sm" type="button" variant="outline">
                按名称排序
              </Button>
              <span className="whitespace-nowrap text-xs text-muted-foreground">
                已启用 {enabledManagers.length} / {managerOrder.length}
              </span>
            </div>
          }
          title="启用的包管理器"
        />
        <div className="hum-settings-manager-grid grid grid-cols-1 min-[720px]:grid-cols-2 min-[1100px]:grid-cols-3">
          {managerOrder.map((managerId) => {
            const enabled = enabledSet.has(managerId);
            const locked = managerId === lockedManager || (enabled && enabledManagers.length === 1);
            const manager = managerSnapshots[managerId];
            const status: DisplayStatus = scanningManagers.has(managerId) ? "Scanning" : manager?.status ?? "Not scanned";
            return (
              <ManagerSettingCard
                enabled={enabled}
                key={managerId}
                locked={locked}
                managerId={managerId}
                managerOrder={managerOrder}
                onReorderManagers={onReorderManagers}
                onSetManagerEnabled={onSetManagerEnabled}
                status={status}
                version={manager?.version ?? null}
              />
            );
          })}
        </div>
      </Panel>
      <div className="hum-settings-details grid min-w-0 gap-6">
        <Panel>
          <PanelHead title="扫描与留存" />
          <div className="grid gap-3 p-4">
            <dl className="fact-list fact-list--columns">
              <div className="fact-row"><dt>扫描方式</dt><dd>按需扫描，不做后台自动刷新</dd></div>
              <div className="fact-row"><dt>启动时</dt><dd>仅扫描首个已启用管理器</dd></div>
              <div className="fact-row"><dt>历史快照</dt><dd>每个管理器保留最近 20 份</dd></div>
              <div className="fact-row"><dt>维护记录</dt><dd>保留最近 500 条已关闭记录</dd></div>
            </dl>
            <p className="text-xs text-muted-foreground">切换启用状态后，进入对应管理器或手动刷新即可读取；历史只读，不构成撤销或维护授权。</p>
          </div>
        </Panel>
        <AppUpdatePanel {...appUpdate} />
      </div>
    </main>
  );
}

function ManagerSettingCard({
  enabled,
  locked,
  managerId,
  managerOrder,
  onReorderManagers,
  onSetManagerEnabled,
  status,
  version,
}: {
  enabled: boolean;
  locked: boolean;
  managerId: ManagerId;
  managerOrder: ManagerId[];
  onReorderManagers: (source: ManagerId, target: ManagerId, placeAfter: boolean) => void;
  onSetManagerEnabled: (managerId: ManagerId, enabled: boolean) => void;
  status: DisplayStatus;
  version: string | null;
}) {
  const cardRef = useRef<HTMLLabelElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dropEdge, setDropEdge] = useState<"left" | "right" | null>(null);

  function effectiveEdge(sourceId: string, edge: "left" | "right"): "left" | "right" {
    let after = edge === "right";
    const from = managerOrder.indexOf(sourceId as ManagerId);
    const to = managerOrder.indexOf(managerId);
    // Dropping on the near half of an adjacent card would keep the current
    // order; move the card to the other side so the drop always reorders.
    if (from >= 0 && to >= 0 && ((from === to - 1 && !after) || (from === to + 1 && after))) {
      after = !after;
    }
    return after ? "right" : "left";
  }

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    const updateEdge = (sourceId: string, data: Record<string | symbol, unknown>) => {
      const edge = extractClosestEdge(data);
      setDropEdge(edge === "left" || edge === "right" ? effectiveEdge(sourceId, edge) : null);
    };

    return combine(
      draggable({
        element,
        dragHandle: handleRef.current ?? undefined,
        getInitialData: () => ({ managerId }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data.managerId !== managerId,
        getData: ({ input, element: target }) => attachClosestEdge(
          { managerId },
          { input, element: target, allowedEdges: ["left", "right"] },
        ),
        onDragEnter: ({ source, self }) => updateEdge(source.data.managerId as string, self.data),
        onDrag: ({ source, self }) => updateEdge(source.data.managerId as string, self.data),
        onDragLeave: () => setDropEdge(null),
        onDrop: ({ source, self }) => {
          const sourceId = source.data.managerId;
          if (typeof sourceId === "string" && sourceId !== managerId) {
            const edge = extractClosestEdge(self.data);
            const placeAfter = edge === "left" || edge === "right"
              ? effectiveEdge(sourceId, edge) === "right"
              : false;
            onReorderManagers(sourceId as ManagerId, managerId, placeAfter);
          }
          setDropEdge(null);
        },
      }),
    );
  }, [managerId, managerOrder, onReorderManagers]);

  return (
    <label
      className={`hum-settings-manager grid min-h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 ${
        locked ? "cursor-not-allowed" : "cursor-pointer hover:bg-muted/60"
      }`}
      data-dragging={dragging || undefined}
      data-drop-position={dropEdge === "left" ? "before" : dropEdge === "right" ? "after" : undefined}
      data-enabled={enabled}
      data-locked={locked}
      ref={cardRef}
    >
      <span
        aria-hidden="true"
        className="hum-settings-manager-grip"
        onClick={(event) => event.preventDefault()}
        ref={handleRef}
        title="拖动排序"
      >
        <DotsSixVertical />
      </span>
      <span className="grid min-w-0 gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{managerLabels[managerId]}</span>
          <StatusBadge className="shrink-0" status={status} />
        </span>
        {version ? <span className="truncate text-xs text-muted-foreground">{version}</span> : null}
      </span>
      <Checkbox
        aria-describedby="manager-settings-help"
        aria-label={`启用 ${managerLabels[managerId]}`}
        checked={enabled}
        disabled={locked}
        onCheckedChange={(checked) => onSetManagerEnabled(managerId, checked === true)}
      />
    </label>
  );
}
