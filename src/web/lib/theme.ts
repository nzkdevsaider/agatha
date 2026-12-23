import { type Theme, isTheme } from "../../core/themes";

const THEME_STORAGE_KEY = "agatha.theme";
const LIGHT_THEME_COLOR = "#ffffff";
const DARK_THEME_COLOR = "#0f1214";

export function themeColor(dark: boolean): string {
  return dark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
}

export function isDarkTheme(theme: Theme, osPrefersDark: boolean): boolean {
  return theme === "dark" || (theme === "system" && osPrefersDark);
}

export function storedTheme(): Theme {
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return isTheme(stored) ? stored : "system";
}

export function applyTheme(theme: Theme) {
  window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  const osPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = isDarkTheme(theme, osPrefersDark);
  document.documentElement.classList.toggle("dark", dark);
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = themeColor(dark);
  }
}
