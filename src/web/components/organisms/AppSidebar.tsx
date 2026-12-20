import { AgathaMark, AgathaWordmark } from "@/brand/AgathaLogo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useI18n } from "@/i18n";
import type { WebModule } from "@/modules/registry";
import { Settings } from "lucide-react";

export interface AppSidebarProps {
  modules: WebModule[];
  activeId: string;
  onOpenSettings: () => void;
}

export function AppSidebar({ modules, activeId, onOpenSettings }: AppSidebarProps) {
  const { t } = useI18n();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => isMobile && setOpenMobile(false);
  return (
    <Sidebar collapsible="icon" mobileTitle={t("nav.ariaLabel")}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={(props) => <a {...props} href="#/dashboard" />}
              onClick={closeOnMobile}
            >
              <AgathaWordmark className="ml-1 h-7! w-auto! group-data-[collapsible=icon]:hidden" />
              <AgathaMark className="mx-auto hidden h-5 group-data-[collapsible=icon]:block" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t("nav.ariaLabel")}>
              <SidebarMenu>
                {modules.map((module) => {
                  const Icon = module.icon;
                  const label = t(module.labelKey);
                  const current = activeId === module.id;
                  return (
                    <SidebarMenuItem key={module.id}>
                      <SidebarMenuButton
                        isActive={current}
                        tooltip={label}
                        render={(props) => (
                          <a
                            {...props}
                            href={`#/${module.path}`}
                            aria-current={current ? "page" : undefined}
                          />
                        )}
                        onClick={closeOnMobile}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </SidebarMenuButton>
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
                                  onClick={closeOnMobile}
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
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={t("settings.title")}
              onClick={() => {
                closeOnMobile();
                onOpenSettings();
              }}
            >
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
