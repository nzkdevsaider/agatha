import { text } from "@/stories/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { Onboarding } from "./Onboarding";
import { ONBOARDING_KEY } from "./steps";
import { onboardingApi } from "./story-mocks";

const meta = {
  title: "Organisms/Onboarding",
  component: Onboarding,
  parameters: { layout: "fullscreen", api: onboardingApi() },
  args: { onDone: fn(async () => {}) },
  beforeEach: () => {
    localStorage.removeItem(ONBOARDING_KEY);
    return () => localStorage.removeItem(ONBOARDING_KEY);
  },
} satisfies Meta<typeof Onboarding>;

export default meta;
type Story = StoryObj<typeof meta>;

const heading = (name: string) => screen.findByRole("heading", { name });
const button = (name: string) => screen.findByRole("button", { name });
const field = (name: string) => screen.findByLabelText(name);

export const BankStep: Story = {};

export const SkipsBankAndGoesBack: Story = {
  parameters: { api: onboardingApi() },
  play: async ({ userEvent }) => {
    await userEvent.click(await button(text("onboarding.skipBank")));
    await heading(text("onboarding.account.title"));
    await userEvent.click(await button(text("onboarding.back")));
    await heading(text("onboarding.bank.title"));
  },
};

export const ResumesStoredStep: Story = {
  parameters: { api: onboardingApi({ startsWithAccount: true }) },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "preferences"),
  play: async () => {
    await heading(text("onboarding.preferences.title"));
  },
};

export const CompletesWithoutAi: Story = {
  parameters: { api: onboardingApi() },
  play: async ({ args, userEvent }) => {
    await userEvent.type(await field(text("banks.field.name")), "Banco Nuevo{Enter}");
    await field(text("accounts.field.openingBalance"));
    const account = await field(text("accounts.field.name"));
    await waitFor(() => expect(account).toHaveFocus());
    await userEvent.type(account, "Main{Enter}");

    await heading(text("onboarding.categories.title"));
    await expect(screen.queryByRole("button", { name: text("onboarding.back") })).toBeNull();
    await expect(await button(text("onboarding.continue"))).toBeDisabled();
    await userEvent.click(await button(text("onboarding.category.housing")));
    await userEvent.click(await button(text("onboarding.continue")));

    await heading(text("onboarding.obligations.title"));
    await expect(await button(text("onboarding.continue"))).toBeDisabled();
    await expect(screen.queryByLabelText(text("obligations.field.name"))).toBeNull();
    await userEvent.click(await button(text("onboarding.suggestion.custom")));
    await userEvent.type(await field(text("obligations.field.name")), "Rent");
    await userEvent.type(await field(text("obligations.field.expected")), "350");
    await userEvent.click(await field(text("obligations.field.category")));
    await userEvent.click(await screen.findByRole("option"));
    await userEvent.click(await button(text("onboarding.obligations.add")));
    await screen.findByRole("list", { name: text("onboarding.obligations.added") });
    await userEvent.click(await button(text("onboarding.continue")));

    await userEvent.click(await button(text("settings.option.general.theme.dark")));
    await expect(document.documentElement).toHaveClass("dark");
    await userEvent.click(await button(text("settings.option.general.theme.light")));
    await userEvent.click(await button(text("onboarding.continue")));

    await userEvent.click(await button(text("onboarding.ai.later")));
    await heading(text("onboarding.done.title"));
    await expect(args.onDone).not.toHaveBeenCalled();
    await waitFor(() => expect(args.onDone).toHaveBeenCalledOnce(), { timeout: 5000 });
    await expect(localStorage.getItem(ONBOARDING_KEY)).toBeNull();
  },
};

export const SkipsObligations: Story = {
  parameters: { api: onboardingApi({ startsWithAccount: true }) },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "obligations"),
  play: async ({ userEvent }) => {
    await userEvent.click(await button(text("onboarding.obligations.later")));
    await heading(text("onboarding.preferences.title"));
  },
};

export const CreatesFirstCard: Story = {
  parameters: { api: onboardingApi({ startsWithAccount: true }) },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "ai"),
  play: async ({ userEvent }) => {
    await field(text("ai.baseUrlLabel"));
    await userEvent.click(await button(text("ai.saveConfigBtn")));
    await heading(text("onboarding.card.title"));
    await userEvent.click(await button(text("onboarding.card.example.daysLeft")));
    await userEvent.click(await button(text("onboarding.card.generate")));
    await screen.findByText(text("onboarding.card.added"), {}, { timeout: 5000 });
    await userEvent.click(await button(text("onboarding.continue")));
    await heading(text("onboarding.done.title"));
  },
};

export const SkipsFirstCard: Story = {
  parameters: { api: onboardingApi({ startsWithAccount: true }) },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "card"),
  play: async ({ userEvent }) => {
    await userEvent.click(await button(text("onboarding.skip")));
    await heading(text("onboarding.done.title"));
  },
};

export const CardNotCreated: Story = {
  parameters: {
    api: {
      ...onboardingApi({ startsWithAccount: true }),
      "POST /api/ai/chat": { reply: "I cannot", toolsUsed: [], stagedProposals: [] },
    },
  },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "card"),
  play: async ({ userEvent }) => {
    await userEvent.type(await field(text("onboarding.card.prompt")), "A pony");
    await userEvent.click(await button(text("onboarding.card.generate")));
    await screen.findByText((content) => content.includes("I cannot"));
  },
};

export const SuggestsSubscription: Story = {
  parameters: {
    api: onboardingApi({ startsWithAccount: true }),
  },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "obligations"),
  play: async ({ userEvent }) => {
    await userEvent.click(await button(text("onboarding.suggestion.gym")));
    await userEvent.type(await field(text("obligations.field.expected")), "30");
    await userEvent.click(await button(text("onboarding.obligations.add")));
    await screen.findByRole("list", { name: text("onboarding.obligations.added") });
  },
};

export const SuggestsCreditCard: Story = {
  parameters: {
    api: onboardingApi({ startsWithAccount: true }),
  },
  beforeEach: () => localStorage.setItem(ONBOARDING_KEY, "obligations"),
  play: async ({ userEvent }) => {
    await userEvent.click(await button(text("onboarding.suggestion.credit")));
    await screen.findByRole("dialog", { name: text("cards.createTitle") });
  },
};
