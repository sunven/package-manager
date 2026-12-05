import { memo, useDeferredValue, useMemo, useState } from "react";
import { Input } from "../../components/ui/input";
import { CaretDown, CaretUp, Trash as Trash2 } from "@phosphor-icons/react";
import { environmentKindLabels, homebrewFilterLabels, mavenFilterLabels, packageKindLabels, pipFilterLabels, signalLabels } from "../constants";
import type {
  HomebrewFilter,
  ManagerSnapshot,
  MavenFilter,
  MavenRepositoryHealth,
  PackageRow,
  PackageSignal,
  DockerResourceHealth,
  PipEnvironmentHealth,
  PipFilter,
} from "../types";
import type { MaintenanceRequest } from "../state";
import { displayMessage, formatCount, formatHomePath, formatHomePathsInText, shorten } from "../utils/format";
import { filteredHomebrewPackages, filteredMavenPackages, filteredPipPackages, indexedPackages, searchAndSortPackages, type PackageSort, type IndexedPackage } from "../utils/filters";
import { cleanupCopyFor } from "../cleanupCopy";
import { androidSdkUninstallBlockReason } from "../androidSdk";
import { cx } from "../utils/classNames";
import { EmptyState, SkeletonRows } from "./ui";
import { PackageActions } from "./PackageActions";
import { Button } from "../../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { TooltipProvider } from "../../components/ui/tooltip";

interface PackageTableProps {
  homeDirectory: string | null;
  manager: ManagerSnapshot | null;
  menuOpenIndex: number | null;
  onCopyPackage: (index: number) => void;
  onCopyPackageAction: (index: number, actionIndex: number) => void;
  onHomebrewFilter: (filter: HomebrewFilter) => void;
  onMavenFilter: (filter: MavenFilter) => void;
  onOpenPackage: (index: number) => void;
  onPipFilter: (filter: PipFilter) => void;
  onRequestCacheCleanup: () => void;
  onRequestPackageUninstall: (index: number) => void;
  onSelectPackage: (index: number | null) => void;
  onToggleActions: (index: number) => void;
  pendingMaintenance: MaintenanceRequest | null;
  scanning: boolean;
  selectedHomebrewFilter: HomebrewFilter;
  selectedMavenFilter: MavenFilter;
  selectedPackageIndex: number | null;
  selectedPipFilter: PipFilter;
}

export const PackageTable = memo(function PackageTable(props: PackageTableProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PackageSort>("name");
  const [descending, setDescending] = useState(false);
  const manager = props.manager;
  const original = useMemo(
    () => !manager ? [] : manager.id === "Homebrew" ? filteredHomebrewPackages(manager, props.selectedHomebrewFilter)
      : manager.id === "Maven" ? filteredMavenPackages(manager, props.selectedMavenFilter)
        : manager.id === "Pip" ? filteredPipPackages(manager, props.selectedPipFilter) : indexedPackages(manager),
    [manager, props.selectedHomebrewFilter, props.selectedMavenFilter, props.selectedPipFilter],
  );
  const deferredQuery = useDeferredValue(query);
  const rows = useMemo(
    () => searchAndSortPackages(original, deferredQuery, sort, descending),
    [original, deferredQuery, sort, descending],
  );
  const changed = () => { props.onSelectPackage(null); };
  const toggleSort = (field: PackageSort) => {
    if (field === sort) setDescending(!descending);
    else {
      setSort(field);
      setDescending(false);
    }
    changed();
  };
  return <TooltipProvider>
    <div className="package-toolbar">
      <Input aria-label="搜索当前管理器的软件包" placeholder="搜索" type="search" value={query} onChange={(event) => { setQuery(event.target.value); changed(); }} className="package-search" />
      <span className="package-count" role="status">{manager ? `${formatCount(rows.length)} / ${formatCount(manager.packages.length)} 项` : "尚未扫描"}</span>
    </div>
    <PackageTableContent
      {...props}
      descending={descending}
      onToggleSort={toggleSort}
      rows={rows}
      sort={sort}
    />
  </TooltipProvider>;
});

function PackageTableContent(props: PackageTableProps & {
  descending: boolean;
  onToggleSort: (field: PackageSort) => void;
  rows: IndexedPackage[];
  sort: PackageSort;
}) {
  const { homeDirectory, manager, scanning } = props;
  if (!manager) {
    if (scanning) return <SkeletonRows label="正在扫描软件包" />;
    return <EmptyState message="尚无清单，请刷新当前管理器" />;
  }

  const unreadMessage = !manager.packages.length && (manager.status === "Missing" || manager.status === "Failed" || manager.status === "Partial")
    ? manager.status === "Missing"
      ? `未找到 ${manager.label}，请查看扫描诊断，确认已安装且应用可以访问`
      : `${manager.label} 扫描不完整，暂未读到条目，请查看扫描诊断后重新扫描`
    : null;

  if (manager.status === "Unsupported") {
    return (
      <div className="px-4 py-4">
        <p className="font-medium text-foreground">{manager.label} 不提供等价的全局软件包清单。</p>
        {manager.unsupportedReason ? <p className="mt-2 text-sm text-muted-foreground">{formatHomePathsInText(displayMessage(manager.unsupportedReason), homeDirectory)}</p> : null}
        <p className="mt-2 text-sm text-muted-foreground">仍可在路径面板查看路径、占用和可用的清理操作。</p>
      </div>
    );
  }

  if (manager.id === "Homebrew") {
    return (
      <>
        <FilterBar
          active={props.selectedHomebrewFilter}
          counts={homebrewFilterCounts(manager)}
          filters={["All", "Formulae", "Casks", "Outdated", "Leaves"]}
          labels={homebrewFilterLabels}
          onSelect={props.onHomebrewFilter}
        />
        <PackageRows emptyMessage={unreadMessage ?? "没有匹配当前筛选条件的 Homebrew 软件包"} {...props} />
      </>
    );
  }

  if (manager.id === "Maven") {
    return (
      <>
        <MavenSummary health={manager.maven} homeDirectory={homeDirectory} />
        <FilterBar active={props.selectedMavenFilter} filters={["All", "Duplicates", "Snapshots"]} labels={mavenFilterLabels} onSelect={props.onMavenFilter} />
        <PackageRows emptyMessage={unreadMessage ?? "没有匹配当前筛选条件的 Maven 构件"} {...props} />
      </>
    );
  }

  if (manager.id === "Pip") {
    return (
      <>
        <PipSummary health={manager.pip} homeDirectory={homeDirectory} />
        <FilterBar
          active={props.selectedPipFilter}
          filters={["All", "Outdated", "Editable", "UserSite", "DirectUrl"]}
          labels={pipFilterLabels}
          onSelect={props.onPipFilter}
        />
        <PackageRows emptyMessage={unreadMessage ?? "没有匹配当前筛选条件的 pip 软件包"} {...props} />
      </>
    );
  }

  if (manager.id === "Docker") {
    return (
      <>
        <DockerSummary
          cleanupAvailable={manager.status !== "Missing" && !scanning}
          health={manager.docker}
          onRequestCacheCleanup={props.onRequestCacheCleanup}
          pendingCleanup={props.pendingMaintenance?.kind === "cleanupCache" && props.pendingMaintenance.managerId === "Docker"}
        />
        <PackageRows emptyMessage={unreadMessage ?? "未找到 Docker 镜像、容器或卷"} {...props} />
      </>
    );
  }

  if (!props.rows.length) {
    return (
      <EmptyState message={unreadMessage ?? (manager.packages.length ? "没有匹配的条目，请调整搜索词" : manager.id === "Cargo" ? "未找到通过 cargo install 安装的二进制 crate" : manager.id === "Fvm" ? "未找到已安装的 Flutter 版本" : manager.id === "Nvm" ? "未找到已安装的 Node 版本" : "未找到全局软件包")} />
    );
  }

  return <PackageRows {...props} />;
}

function PackageRows(props: PackageTableProps & {
  descending: boolean;
  emptyMessage?: string;
  onToggleSort: (field: PackageSort) => void;
  rows: IndexedPackage[];
  sort: PackageSort;
}) {
  const { emptyMessage, homeDirectory, manager, rows, selectedPackageIndex } = props;
  if (!rows.length) return emptyMessage ? <EmptyState message={emptyMessage} /> : null;
  if (!manager) return null;
  const compact = manager.id === "Npm" || manager.id === "Pnpm" || manager.id === "Nvm" || manager.id === "Fvm";

  return (
    <Table className="hum-package-table table-fixed">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead aria-sort={props.sort === "name" ? (props.descending ? "descending" : "ascending") : undefined} className="hum-package-name-column">
            <SortButton active={props.sort === "name"} descending={props.descending} label="名称" onClick={() => props.onToggleSort("name")} />
          </TableHead>
          <TableHead aria-sort={props.sort === "version" ? (props.descending ? "descending" : "ascending") : undefined} className="hum-package-version-column">
            <SortButton active={props.sort === "version"} descending={props.descending} label="版本" onClick={() => props.onToggleSort("version")} />
          </TableHead>
          <TableHead className="hum-package-actions-column"><span className="sr-only">操作</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ pkg, index }) => {
          const location = packageLocation(pkg, homeDirectory);
          const kind = compact || pkg.kind === "Generic" ? null : packageKindLabels[pkg.kind];
          const locationTitle = [kind, shorten(formatHomePathsInText(pkg.source, homeDirectory)), pkg.path ? formatHomePath(pkg.path, homeDirectory) : null].filter(Boolean).join(" · ");
          return (
            <TableRow
              className="cursor-pointer"
              data-state={index === selectedPackageIndex ? "selected" : undefined}
              key={`${pkg.name}-${pkg.version}-${index}`}
              onClick={() => props.onSelectPackage(index)}
            >
              <TableCell className="hum-package-name-cell">
                <PackageName pkg={pkg} selected={index === selectedPackageIndex} onSelect={() => props.onSelectPackage(index)} />
                <span className="hum-package-subline">
                  {kind ? <span className="hum-package-kind">{kind}</span> : null}
                  <span className="hum-package-path" title={locationTitle}>{location}</span>
                  {pkg.signals.map((signal) => <SignalText key={signal} signal={signal} />)}
                </span>
              </TableCell>
              <TableCell className="hum-package-version-cell" title={pkg.version}>{pkg.version}</TableCell>
              <TableCell className="hum-package-actions-column">
                <PackageActions
                  index={index}
                  managerId={manager.id}
                  menuOpen={props.menuOpenIndex === index}
                  onCopyPackage={props.onCopyPackage}
                  onCopyPackageAction={props.onCopyPackageAction}
                  onOpenPackage={props.onOpenPackage}
                  onRequestUninstall={props.onRequestPackageUninstall}
                  onToggle={props.onToggleActions}
                  pendingUninstall={isPendingUninstall(props.pendingMaintenance, manager.id, index, pkg.name)}
                  pkg={pkg}
                  uninstallBlockedReason={manager.id === "AndroidSdk" ? androidSdkUninstallBlockReason(manager, pkg) : null}
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function SortButton({
  active,
  descending,
  label,
  onClick,
}: {
  active: boolean;
  descending: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button aria-label={`按${label}排序`} className="hum-sort" data-active={active} onClick={onClick} type="button">
      {label}
      {active ? (descending ? <CaretDown aria-hidden="true" /> : <CaretUp aria-hidden="true" />) : null}
    </button>
  );
}

function SignalText({ signal }: { signal: PackageSignal }) {
  return (
    <span className={cx("hum-package-signal", signal === "Outdated" && "hum-package-signal-warn")}>
      {signalLabels[signal]}
    </span>
  );
}

function packageLocation(pkg: PackageRow, homeDirectory: string | null) {
  if (pkg.kind === "AndroidSdkComponent") return shorten(formatHomePathsInText(pkg.source, homeDirectory));
  if (pkg.path) return formatHomePath(pkg.path, homeDirectory);
  return shorten(formatHomePathsInText(pkg.source, homeDirectory));
}

function PackageName({ onSelect, pkg, selected }: {
  onSelect: () => void;
  pkg: PackageRow;
  selected: boolean;
}) {
  return (
    <button
      aria-label={`选择 ${pkg.name} ${pkg.version}`}
      aria-pressed={selected}
      className="hum-package-name-trigger min-w-0 max-w-full truncate rounded-sm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
      title={pkg.name}
      type="button"
    >
      {pkg.name}
    </button>
  );
}

function isPendingUninstall(pending: MaintenanceRequest | null, managerId: ManagerSnapshot["id"] | undefined, index: number, packageName: string) {
  return (pending?.kind === "uninstallGlobalPackage" || pending?.kind === "uninstallSdkComponent") && pending.managerId === managerId && pending.packageIndex === index && pending.packageName === packageName;
}

function MavenSummary({ health, homeDirectory }: { health: MavenRepositoryHealth | null; homeDirectory: string | null }) {
  if (!health) return null;
  const scanStatus = health.repositoryScanStatus.partial ? "部分可用" : "就绪";

  return (
    <div className="manager-summary">
      <div className="manager-facts">
        <Fact label="构件" value={formatCount(health.artifactCount)} />
        <Fact label="版本" value={formatCount(health.versionCount)} />
        <Fact label="快照版" value={formatCount(health.snapshotCount)} />
        <Fact label="多版本" value={formatCount(health.duplicateArtifactCount)} />
        <Fact label="扫描" value={scanStatus} />
      </div>
      <p className="manager-summary-note">{formatHomePath(health.localRepository, homeDirectory)}</p>
      {health.repositoryScanStatus.message ? (
        <p className="manager-summary-note">
          {formatHomePathsInText(displayMessage(health.repositoryScanStatus.message), homeDirectory)} · 已扫描 {formatCount(health.repositoryScanStatus.scannedVersionDirs)} 个版本目录 · 跳过 {formatCount(health.repositoryScanStatus.skipped)} 项
        </p>
      ) : null}
    </div>
  );
}

function PipSummary({ health, homeDirectory }: { health: PipEnvironmentHealth | null; homeDirectory: string | null }) {
  if (!health) return null;
  const outdatedValue = health.outdatedStatus === "Ready" ? formatCount(health.outdatedCount) : health.outdatedStatus === "Pending" ? "等待中" : "失败";

  return (
    <div className="manager-summary">
      <div className="manager-facts">
        <Fact label="已安装" value={formatCount(health.installedCount)} />
        <Fact label="可更新" value={outdatedValue} />
        <Fact label="可编辑" value={formatCount(health.editableCount)} />
        <Fact label="直接 URL" value={formatCount(health.directUrlCount)} />
        <Fact label="环境" value={environmentKindLabels[health.environmentKind]} />
      </div>
      <p className="manager-summary-note">{health.pythonVersion} · {formatHomePath(health.pythonExecutable, homeDirectory)}</p>
      {health.outdatedMessage && health.outdatedStatus === "Failed" ? <p className="manager-summary-error">{formatHomePathsInText(displayMessage(health.outdatedMessage), homeDirectory)}</p> : null}
    </div>
  );
}

function DockerSummary({
  cleanupAvailable,
  health,
  onRequestCacheCleanup,
  pendingCleanup,
}: {
  cleanupAvailable: boolean;
  health: DockerResourceHealth | null;
  onRequestCacheCleanup: () => void;
  pendingCleanup: boolean;
}) {
  if (!health) return null;
  const diskRows = health.diskUsage.slice(0, 4);
  const cleanupCopy = cleanupAvailable ? cleanupCopyFor("Docker") : null;

  return (
    <div className="manager-summary">
      <div className="manager-facts">
        <Fact label="镜像" value={formatCount(health.imageCount)} />
        <Fact label="容器" value={formatCount(health.containerCount)} />
        <Fact label="运行中" value={formatCount(health.runningContainerCount)} />
        <Fact label="卷" value={formatCount(health.volumeCount)} />
        <Fact label="悬空镜像（dangling）" value={formatCount(health.danglingImageCount)} />
        <Fact label="未使用镜像（含悬空）" value={formatCount(health.unusedImageCount)} />
      </div>
      {diskRows.length ? (
        <div className="manager-disk-facts">
          {diskRows.map((row) => (
            <div className="manager-fact-row" key={row.resourceType}>
              <span>{row.resourceType} · 可回收 <b>{dockerSize(row.reclaimable)}</b></span>
              <span>Docker 报告占用 {dockerSize(row.size)}</span>
            </div>
          ))}
        </div>
      ) : health.diskUsageStatus === "Failed" ? (
        <p className="manager-summary-error">{displayMessage(health.diskUsageMessage ?? "Docker disk usage failed")}</p>
      ) : null}
      <p className="manager-summary-note">以上为 docker system df 的报告值。本次清理依次删除构建缓存、dangling 镜像和未被任何容器引用的匿名卷（需要 Docker API 1.42+）；报告值不代表本次实际释放空间，Volumes 行包含具名卷，容器和具名卷不在清理范围内。</p>
      {cleanupCopy ? (
        <div className="manager-summary-actions">
          <Button disabled={pendingCleanup} onClick={onRequestCacheCleanup} size="sm" type="button" variant="outline">
            <Trash2 data-icon="inline-start" />
            {pendingCleanup ? "清理中" : cleanupCopy.action}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span className="manager-fact">
      <span>{label}</span>
      <b>{value}</b>
    </span>
  );
}

function dockerSize(value: string | null) {
  if (!value) return "—";
  return value.replace(/(\d)([A-Za-z])/g, "$1 $2");
}

function FilterBar<T extends string>({
  active,
  counts,
  filters,
  labels,
  onSelect,
}: {
  active: T;
  counts?: Partial<Record<T, number | string>>;
  filters: T[];
  labels: Record<T, string>;
  onSelect: (filter: T) => void;
}) {
  return (
    <div aria-label="筛选" className="package-filters" role="group">
      {filters.map((filter) => {
        const count = counts?.[filter];
        return (
          <button
            aria-pressed={active === filter}
            className="package-filter"
            key={filter}
            onClick={() => onSelect(filter)}
            type="button"
          >
            {labels[filter]}
            {count !== undefined ? <span className="package-filter-count">{count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function homebrewFilterCounts(manager: ManagerSnapshot): Partial<Record<HomebrewFilter, number>> {
  const maintenance = manager.homebrew;
  if (!maintenance) return { All: manager.packages.length };

  return {
    All: manager.packages.length,
    Formulae: maintenance.formulaCount,
    Casks: maintenance.caskCount,
    Outdated: maintenance.outdatedCount,
    Leaves: maintenance.leafCount,
  };
}
