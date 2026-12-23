import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "@/i18n";
import { STORY_LOCALE } from "@/stories/i18n";
import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { MotionGlobalConfig } from "motion/react";
import { LOCALES, isLocale } from "../src/core/locales";
import { type ApiMocks, installApiMock } from "../src/web/stories/api-mock";
import "../src/web/index.css";

MotionGlobalConfig.skipAnimations = navigator.webdriver;

const preview: Preview = {
  tags: ["autodocs"],
  globalTypes: {
    locale: {
      description: "Interface language",
      toolbar: { icon: "globe", items: [...LOCALES], dynamicTitle: true },
    },
  },
  initialGlobals: { locale: STORY_LOCALE },
  parameters: {
    layout: "centered",
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    options: {
      storySort: {
        order: [
          "Brand",
          ["Overview", "Logo", "Typography", "Tokens", "*"],
          "Molecules",
          "Organisms",
          "Templates",
        ],
      },
    },
  },
  decorators: [
    withThemeByClassName({ themes: { light: "", dark: "dark" }, defaultTheme: "light" }),
    (Story, context) => {
      installApiMock((context.parameters.api as ApiMocks | undefined) ?? {});
      const locale = isLocale(context.globals.locale) ? context.globals.locale : STORY_LOCALE;
      return (
        <I18nProvider key={locale} initialLocale={locale}>
          <TooltipProvider>
            <Story />
          </TooltipProvider>
        </I18nProvider>
      );
    },
  ],
};

export default preview;
