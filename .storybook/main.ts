import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  framework: "@storybook/react-vite",
  stories: ["../src/web/**/*.mdx", "../src/web/**/*.stories.tsx"],
  addons: [
    "@storybook/addon-docs",
    "@storybook/addon-a11y",
    "@storybook/addon-themes",
    "@storybook/addon-vitest",
    "@chromatic-com/storybook",
    "@storybook/addon-mcp",
  ],
  typescript: { reactDocgen: "react-docgen-typescript" },
  core: { disableTelemetry: true },
};

export default config;
