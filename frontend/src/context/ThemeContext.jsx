import { useEffect, useMemo, useState } from "react";
import { ThemeContext } from "./theme-context.js";
const STORAGE_KEY = "fixit.theme";
const VALID_THEMES = new Set(["light", "dark", "system"]);

function readThemePreference() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return VALID_THEMES.has(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function resolveTheme(preference, prefersDark) {
  if (preference === "system") return prefersDark ? "dark" : "light";
  return preference;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readThemePreference);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const resolved = resolveTheme(theme, media.matches);
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "dark" ? "#111c2b" : "#f5f8fb");
    };

    applyTheme();
    if (theme === "system") media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // The app remains usable when browser storage is disabled.
    }
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

