import { CURRENCY_KEY } from "../core/currency";
import type { AgathaDbHandle } from "../db/client";
import { createWebhookChannel } from "../services/notification-channels/webhook";
import { renderForChannel } from "../services/notification-render";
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
import { settingsModule } from "./settings";
import type { AgathaModule, ModuleDeps, ModuleTool, NotificationDeps } from "./types";

export const agathaModules: AgathaModule[] = [
  dashboardModule,
  obligationsModule,
  movementsModule,
  accountsModule,
  categoriesModule,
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
    module.notifications ? [{ module: module.id, ...module.notifications(deps) }] : [],
  );
}

export function createNotificationService(
  handle: AgathaDbHandle,
  deps: NotificationDeps,
): NotificationService {
  const { settingsService } = deps;
  const webhook = createWebhookChannel({
    url: () => settingsService.get<string>("notifications.webhookUrl").trim(),
    secret: () => process.env.AGATHA_WEBHOOK_SECRET ?? "",
  });
  return new NotificationService(handle, createNotificationSources(deps), [webhook], (item) =>
    renderForChannel(
      item,
      settingsService.get<string>("general.locale"),
      settingsService.get<string>(CURRENCY_KEY),
    ),
  );
}
