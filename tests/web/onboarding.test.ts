import { describe, expect, test } from "bun:test";
import { DEFAULT_DASHBOARD_LAYOUT } from "../../src/core/dashboard";
import { findGeneratedWidget } from "../../src/web/components/organisms/onboarding/generated-widget";
import { resolveStep } from "../../src/web/components/organisms/onboarding/steps";

describe("onboarding steps", () => {
  const empty = { hasAccount: false, hasBank: false };
  const ready = { hasAccount: true, hasBank: true };

  test("starts at the currency, before any amount is typed", () => {
    expect(resolveStep(null, empty)).toBe("currency");
    expect(resolveStep(null, { hasAccount: false, hasBank: true })).toBe("currency");
    expect(resolveStep("bank", empty)).toBe("bank");
  });

  test("resumes the stored step once there is an account", () => {
    expect(resolveStep("preferences", ready)).toBe("preferences");
  });

  test("never asks for a second account", () => {
    expect(resolveStep("account", ready)).toBe("categories");
  });

  test("goes back to the start when the stored step has no account behind it", () => {
    expect(resolveStep("obligations", empty)).toBe("currency");
    expect(resolveStep("nonsense", empty)).toBe("currency");
  });
});

describe("generated widget", () => {
  const before = DEFAULT_DASHBOARD_LAYOUT;
  const added = { id: "mine", kind: "metric" as const, metric: "freeCash" as const };

  test("finds an added widget", () => {
    expect(findGeneratedWidget(before, { widgets: [...before.widgets, added] })?.id).toBe("mine");
  });

  test("finds a rewritten widget but ignores one that only moved", () => {
    const [first, ...rest] = before.widgets;
    if (!first) throw new Error("missing widget");
    expect(findGeneratedWidget(before, { widgets: [{ ...first, x: 3 }, ...rest] })).toBeUndefined();
    const renamed = { ...first, title: { en: "Other" } };
    expect(findGeneratedWidget(before, { widgets: [renamed, ...rest] })?.id).toBe(first.id);
  });
});
