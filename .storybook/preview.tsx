import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "@/i18n";
import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { type ApiMocks, installApiMock } from "../src/web/stories/api-mock";
import "../src/web/index.css";

const preview: Preview = {
  tags: ["autodocs"],
  parameters: {
    layout: "centered",
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    options: {
      storySort: { order: [
        "Brand",
        ["Overview", "Logo", "Typography", "Tokens", "*"],
        "Molecules",
        "Organisms",
        "Templates",
      ] },
    },
  },
  decorators: [
    withThemeByClassName({ themes: { light: "", dark: "dark" }, defaultTheme: "light" }),
    (Story, context) => {
      installApiMock((context.parameters.api as ApiMocks | undefined) ?? {});
      return (
        <I18nProvider>
          <TooltipProvider>
            <Story />
          </TooltipProvider>
        </I18nProvider>
      );
    },
  ],
};

export default preview;
