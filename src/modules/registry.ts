import type { ModuleSettingDefinition } from "../services/settings-service";
import { accountsModule } from "./accounts";
import { auditModule } from "./audit";
import { missionModule } from "./mission";
import { movementsModule } from "./movements";
import { obligationsModule } from "./obligations";
import { proposalsModule } from "./proposals";
import { rulesModule } from "./rules";
import { settingsModule } from "./settings";
import type { AgathaModule, ModuleDeps, ModuleTool } from "./types";

export const agathaModules: AgathaModule[] = [
  missionModule,
  obligationsModule,
  movementsModule,
  accountsModule,
  rulesModule,
  proposalsModule,
  auditModule,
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
