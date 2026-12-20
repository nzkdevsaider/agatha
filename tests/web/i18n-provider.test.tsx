import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { I18nProvider, useI18n } from "../../src/web/i18n";

function SettingsTitle() {
  const { t } = useI18n();
  return <span>{t("settings.title")}</span>;
}

describe("I18nProvider", () => {
  test("uses the given initial locale instead of the browser one", () => {
    const html = renderToString(
      <I18nProvider initialLocale="es">
        <SettingsTitle />
      </I18nProvider>,
    );
    expect(html).toContain("Configuración");
  });

  test("falls back to English without an initial locale", () => {
    const html = renderToString(
      <I18nProvider>
        <SettingsTitle />
      </I18nProvider>,
    );
    expect(html).toContain("Settings");
  });
});
