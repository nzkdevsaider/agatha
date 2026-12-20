import { AgathaMark, AgathaWordmark } from "@/brand/AgathaLogo";
import { AstroidIcon } from "@/components/icons/astroid";
import { Kbd } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useI18n } from "@/i18n";
import type { TransactionRowView } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";
import type { WebModule } from "@/modules/registry";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  History,
  Plus,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";

export const NEW_MOVEMENT_SHORTCUT = "n";

export interface AppSidebarProps {
  modules: WebModule[];
  activeId: string;
  badges?: Partial<Record<string, number>>;
  recentMovements: TransactionRowView[] | null;
  aiStatus: string | null;
  onNewMovement: () => void;
  onOpenMovement: (transactionId: string) => void;
  onOpenChat: () => void;
  onOpenSettings: () => void;
}

export function AppSidebar({
  modules,
  activeId,
  badges = {},
  recentMovements,
  aiStatus,
  onNewMovement,
  onOpenMovement,
  onOpenChat,
  onOpenSettings,
}: AppSidebarProps) {
  const { t } = useI18n();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => isMobile && setOpenMobile(false);
  const runAndClose = (action: () => void) => () => {
    closeOnMobile();
    action();
  };
  useNewMovementShortcut(onNewMovement);
  useCloseOnNavigation(isMobile, setOpenMobile);

  return (
    <Sidebar collapsible="icon" mobileTitle={t("nav.ariaLabel")}>
      <SidebarHeader className="gap-3">
        <div className="flex items-center justify-between gap-2 px-1 pt-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <a
            href="#/dashboard"
            className="rounded-md ring-sidebar-ring outline-hidden focus-visible:ring-2"
          >
            <AgathaWordmark className="ml-1 h-7! w-auto! group-data-[collapsible=icon]:hidden" />
            <AgathaMark className="hidden h-5 group-data-[collapsible=icon]:block" />
          </a>
          <SidebarTrigger
            aria-label={t("nav.toggleSidebar")}
            className="hidden text-muted-foreground md:inline-flex"
          />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip={t("sidebar.newMovement")}
              onClick={runAndClose(onNewMovement)}
              aria-keyshortcuts={NEW_MOVEMENT_SHORTCUT.toUpperCase()}
              className="h-10 bg-primary font-medium text-primary-foreground shadow-xs hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground group-data-[collapsible=icon]:p-2!"
            >
              <Plus aria-hidden="true" />
              <span>{t("sidebar.newMovement")}</span>
              <Kbd className="ml-auto bg-primary-foreground/15 text-primary-foreground">
                {NEW_MOVEMENT_SHORTCUT.toUpperCase()}
              </Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t("nav.ariaLabel")}>
              <SidebarMenu>
                {modules.map((module) => (
                  <ModuleItem
                    key={module.id}
                    module={module}
                    activeId={activeId}
                    badge={badges[module.id]}
                  />
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="mx-4 group-data-[collapsible=icon]:hidden" />

        <RecentMovements
          movements={recentMovements}
          onOpenMovement={(id) => runAndClose(() => onOpenMovement(id))()}
        />
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu className="gap-1">
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip={t("sidebar.askAgatha")}
              onClick={runAndClose(onOpenChat)}
              className="h-auto rounded-lg border border-sidebar-border bg-background py-2 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-2!"
            >
              <AstroidIcon aria-hidden="true" className="text-primary" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{t("sidebar.askAgatha")}</span>
                <span className="truncate text-muted-foreground text-xs">
                  {aiStatus ?? t("sidebar.aiNotConnected")}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="text-muted-foreground" />
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={t("settings.title")} onClick={runAndClose(onOpenSettings)}>
              <Settings aria-hidden="true" />
              <span>{t("settings.title")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function ModuleItem({
  module,
  activeId,
  badge,
}: {
  module: WebModule;
  activeId: string;
  badge: number | undefined;
}) {
  const { t, tc } = useI18n();
  const Icon = module.icon;
  const label = t(module.labelKey);
  const current = activeId === module.id;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={current}
        tooltip={label}
        render={(props) => (
          <a {...props} href={`#/${module.path}`} aria-current={current ? "page" : undefined} />
        )}
      >
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </SidebarMenuButton>
      {badge ? (
        <SidebarMenuBadge className="rounded-md bg-sidebar-accent px-1.5 tabular-nums">
          <span aria-hidden="true">{badge}</span>
          <span className="sr-only">{tc("sidebar.pending", badge)}</span>
        </SidebarMenuBadge>
      ) : null}
      {module.children && (
        <SidebarMenuSub>
          {module.children.map((child) => {
            const ChildIcon = child.icon;
            const childCurrent = activeId === child.id;
            return (
              <SidebarMenuSubItem key={child.id}>
                <SidebarMenuSubButton
                  isActive={childCurrent}
                  render={(props) => (
                    <a
                      {...props}
                      href={`#/${child.path}`}
                      aria-current={childCurrent ? "page" : undefined}
                    />
                  )}
                >
                  <ChildIcon aria-hidden="true" />
                  <span>{t(child.labelKey)}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

const MOVEMENT_ICONS = {
  Income: ArrowDownLeft,
  RealExpense: ArrowUpRight,
  Transfer: ArrowLeftRight,
  ReconciliationAdjustment: ArrowLeftRight,
} as const;

function RecentMovements({
  movements,
  onOpenMovement,
}: {
  movements: TransactionRowView[] | null;
  onOpenMovement: (transactionId: string) => void;
}) {
  const { t, locale, secret } = useI18n();
  const now = useMinuteClock();
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel className="font-medium text-[11px] uppercase tracking-wider">
        {t("sidebar.recentMovements")}
      </SidebarGroupLabel>
      <SidebarGroupAction
        title={t("sidebar.viewAllMovements")}
        aria-label={t("sidebar.viewAllMovements")}
        render={(props) => <a {...props} href="#/movements" />}
      >
        <History aria-hidden="true" />
      </SidebarGroupAction>
      <SidebarGroupContent>
        <SidebarMenu>
          {movements === null ? (
            ["first", "second", "third"].map((placeholder) => (
              <SidebarMenuItem key={placeholder}>
                <SidebarMenuSkeleton showIcon />
              </SidebarMenuItem>
            ))
          ) : movements.length === 0 ? (
            <p className="px-2 py-1.5 text-muted-foreground text-sm">{t("sidebar.recentEmpty")}</p>
          ) : (
            movements.map((movement) => {
              const Icon = MOVEMENT_ICONS[movement.type];
              return (
                <SidebarMenuItem key={movement.id}>
                  <SidebarMenuButton onClick={() => onOpenMovement(movement.id)}>
                    <Icon aria-hidden="true" className="text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{secret(movement.description)}</span>
                    <time
                      dateTime={movement.createdAt}
                      className="shrink-0 text-muted-foreground text-xs tabular-nums"
                    >
                      {formatRelativeTime(movement.createdAt, locale, now)}
                    </time>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function useCloseOnNavigation(isMobile: boolean, setOpenMobile: (open: boolean) => void) {
  useEffect(() => {
    if (!isMobile) return;
    const close = () => setOpenMobile(false);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, [isMobile, setOpenMobile]);
}

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select, [role=dialog]") !== null)
  );
}

function useNewMovementShortcut(onNewMovement: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== NEW_MOVEMENT_SHORTCUT) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      onNewMovement();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onNewMovement]);
}
