import { CURRENCIES, CURRENCY_KEY, DEFAULT_CURRENCY } from "../core/currency";
import { LOCALES } from "../core/locales";
import { THEMES } from "../core/themes";
import { type AgathaModule, moduleTool } from "./types";

export const settingsModule: AgathaModule = {
  id: "settings",
  settings: [
    { key: "general.locale", type: "select", default: "es", options: [...LOCALES] },
    { key: CURRENCY_KEY, type: "select", default: DEFAULT_CURRENCY, options: CURRENCIES },
    { key: "general.theme", type: "select", default: "system", options: [...THEMES] },
    { key: "general.privateMode", type: "switch", default: false },
  ],
  tools: ({ settingsService }) => [
    moduleTool(
      "list_settings",
      "Returns every module preference and general setting with its type and current value.",
      {},
      () => ({
        settings: settingsService.list().filter((item) => item.key !== "notifications.webhookUrl"),
      }),
    ),
  ],
};
