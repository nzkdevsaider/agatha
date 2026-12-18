import type { AgathaDbHandle } from "../db/client";
import { NotificationService, type NotificationSource } from "../services/notification-service";
import type { ModuleSettingDefinition } from "../services/settings-service";
import { accountsModule } from "./accounts";
import { auditModule } from "./audit";
import { categoriesModule } from "./categories";
import { dashboardModule } from "./dashboard";
import { movementsModule } from "./movements";
import { notificationsModule } from "./notifications";
import { obligationsModule } from "./obligations";
import { proposalsModule } from "./proposals";
import { rulesModule } from "./rules";
import { settingsModule } from "./settings";
import type { AgathaModule, ModuleDeps, ModuleTool, NotificationDeps } from "./types";

export const agathaModules: AgathaModule[] = [
  dashboardModule,
  obligationsModule,
  movementsModule,
  accountsModule,
  categoriesModule,
  rulesModule,
  proposalsModule,
  auditModule,
  notificationsModule,
  settingsModule,
];

export function createModuleTools(deps: ModuleDeps): ModuleTool[] {
  return agathaModules.flatMap((module) => module.tools(deps));
}

export function moduleSettingDefinitions(): ModuleSettingDefinition[] {
  return agathaModules.flatMap((module) =>
    (module.settings ?? []).map((definition) => ({ ...definition, module: module.id })),
  );
}

export function createNotificationSources(deps: NotificationDeps): NotificationSource[] {
  return agathaModules.flatMap((module) =>
    module.notifications ? [module.notifications(deps)] : [],
  );
}

export function createNotificationService(
  handle: AgathaDbHandle,
  deps: NotificationDeps,
): NotificationService {
  return new NotificationService(handle, createNotificationSources(deps));
}
