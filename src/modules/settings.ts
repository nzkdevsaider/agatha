import { LOCALES } from "../core/locales";
import { type AgathaModule, moduleTool } from "./types";

export const settingsModule: AgathaModule = {
  id: "settings",
  settings: [
    { key: "general.locale", type: "select", default: "es", options: [...LOCALES] },
    { key: "general.privateMode", type: "switch", default: false },
  ],
  tools: ({ settingsService }) => [
    moduleTool(
      "list_settings",
      "Returns every module preference and general setting with its type and current value.",
      {},
      () => ({ settings: settingsService.list() }),
    ),
  ],
};
