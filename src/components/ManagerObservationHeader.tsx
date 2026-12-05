import { Button } from "../../components/ui/button";
import type { ManagerScanState } from "../managerScanning";
import { scanStateLabel } from "../managerScanning";
import type { ObservationCoverageItem } from "../observationCoverage";
import { ObservationState } from "./ObservationState";

export function ManagerObservationHeader({
  item,
  scanState,
  scanMeta,
  scanning,
  busy,
  onRefresh,
  now,
}: {
  item: ObservationCoverageItem;
  scanState?: ManagerScanState;
  scanMeta: string;
  scanning: boolean;
  busy: boolean;
  onRefresh: () => void;
  now?: number;
}) {
  const phaseDetail = scanStateLabel(scanState?.phase);
  const extra = phaseDetail || scanMeta
    ? <span className="flex min-w-0 flex-col gap-0.5">
        {phaseDetail ? <span>{phaseDetail}</span> : null}
        {scanMeta ? <span>{scanMeta}</span> : null}
      </span>
    : null;

  return (
    <div className="manager-observation-strip">
      <ObservationState
        extra={extra}
        item={item}
        live
        now={now}
        showNote={item.status !== "failed" && item.status !== "partial"}
        variant="strip"
      />
      <Button className="manager-refresh" disabled={scanning || busy} onClick={onRefresh} size="sm" type="button" variant="outline">
        刷新当前管理器
      </Button>
    </div>
  );
}
