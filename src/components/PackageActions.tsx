import { ArrowSquareOut as ExternalLink, Copy, DotsThree, TerminalWindow as Terminal, Trash as Trash2 } from "@phosphor-icons/react";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import type { PackageRow } from "../types";
import { actionLabel } from "../utils/format";

const uninstallLabels = {
  Npm: "卸载全局包",
  Pnpm: "卸载全局包",
  AndroidSdk: "卸载 SDK 组件",
} as const;

export function PackageActions({
  index,
  managerId,
  menuOpen,
  onCopyPackage,
  onCopyPackageAction,
  onOpenPackage,
  onRequestUninstall,
  onToggle,
  pendingUninstall,
  pkg,
  uninstallBlockedReason,
}: {
  index: number;
  managerId: string;
  menuOpen: boolean;
  onCopyPackage: (index: number) => void;
  onCopyPackageAction: (index: number, actionIndex: number) => void;
  onOpenPackage: (index: number) => void;
  onRequestUninstall: (index: number) => void;
  onToggle: (index: number) => void;
  pendingUninstall: boolean;
  pkg: PackageRow;
  uninstallBlockedReason?: string | null;
}) {
  const uninstallLabel = uninstallLabels[managerId as keyof typeof uninstallLabels] ?? null;

  return (
    <DropdownMenu open={menuOpen} onOpenChange={() => onToggle(index)}>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label="操作"
          className="hum-row-action"
          onClick={(event) => event.stopPropagation()}
          size="icon-xs"
          title="操作"
          type="button"
          variant="ghost"
        >
          <DotsThree />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuGroup>
          <ActionItem icon={<Copy />} onClick={() => onCopyPackage(index)}>
            {managerId === "AndroidSdk" ? "复制组件 ID" : "复制包名"}
          </ActionItem>
          {pkg.actions.map((action, actionIndex) => (
            <ActionItem icon={<Terminal />} key={`${action.preview}-${actionIndex}`} onClick={() => onCopyPackageAction(index, actionIndex)}>
              {actionLabel(action)}
            </ActionItem>
          ))}
          {pkg.path ? (
            <ActionItem icon={<ExternalLink />} onClick={() => onOpenPackage(index)}>
              打开路径
            </ActionItem>
          ) : null}
        </DropdownMenuGroup>
        {uninstallLabel ? (
          <>
            <DropdownMenuSeparator />
            <ActionItem
              disabled={pendingUninstall || Boolean(uninstallBlockedReason)}
              icon={<Trash2 />}
              onClick={() => onRequestUninstall(index)}
              title={uninstallBlockedReason ?? undefined}
              variant="destructive"
            >
              {pendingUninstall ? "卸载中" : uninstallLabel}
            </ActionItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActionItem({
  children,
  disabled,
  icon,
  onClick,
  title,
  variant = "default",
}: {
  children: React.ReactNode;
  disabled?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
  title?: string;
  variant?: "default" | "destructive";
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        if (disabled) return;
        onClick();
      }}
      title={title}
      variant={variant}
    >
      {icon}
      <span className="whitespace-nowrap">{children}</span>
    </DropdownMenuItem>
  );
}
