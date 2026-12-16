import { accountsModule } from "./accounts";
import { auditModule } from "./audit";
import { missionModule } from "./mission";
import { movementsModule } from "./movements";
import { obligationsModule } from "./obligations";
import { proposalsModule } from "./proposals";
import { rulesModule } from "./rules";
import type { AgathaModule, ModuleDeps, ModuleTool } from "./types";

export const agathaModules: AgathaModule[] = [
  missionModule,
  obligationsModule,
  movementsModule,
  accountsModule,
  rulesModule,
  proposalsModule,
  auditModule,
];

export function createModuleTools(deps: ModuleDeps): ModuleTool[] {
  return agathaModules.flatMap((module) => module.tools(deps));
}
