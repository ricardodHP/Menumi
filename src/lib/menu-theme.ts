import type { RestaurantInfo } from "@/data/restaurant";

export type MenuTheme = "light" | "dark";

export const MENU_THEMES: ReadonlyArray<{
  value: MenuTheme;
  label: string;
  description: string;
}> = [
  {
    value: "light",
    label: "Claro",
    description: "La apariencia actual, luminosa y familiar.",
  },
  {
    value: "dark",
    label: "Oscuro",
    description: "Fondos oscuros para una experiencia más cómoda con poca luz.",
  },
];

const DARK_THEME_VARS: Record<string, string> = {
  "--background": "222 30% 10%",
  "--foreground": "210 25% 96%",
  "--card": "222 24% 14%",
  "--card-foreground": "210 25% 96%",
  "--popover": "222 24% 14%",
  "--popover-foreground": "210 25% 96%",
  "--primary-foreground": "222 30% 10%",
  "--secondary": "222 20% 22%",
  "--secondary-foreground": "210 25% 96%",
  "--muted": "222 20% 20%",
  "--muted-foreground": "215 16% 72%",
  "--border": "222 16% 28%",
  "--input": "222 16% 28%",
  "--accent-foreground": "222 30% 10%",
  "--shadow-card": "0 2px 12px -2px hsl(0 0% 0% / 0.35)",
  "--shadow-elevated": "0 8px 30px -8px hsl(0 0% 0% / 0.55)",
};

/**
 * Per-template dark-mode token overrides preserving each template's hue family
 * so token pairs (primary/primary-foreground, primary/surface, accent/surface,
 * and accent/accent-foreground) compute to >= 4.5:1 on dark reference surfaces.
 * Note: token ratios alone do not constitute a full product WCAG audit.
 */
const DARK_TEMPLATE_CONTRAST_OVERRIDES: Partial<
  Record<RestaurantInfo["cuisineTemplate"], Record<string, string>>
> = {
  japanese: {
    "--accent": "220 22% 72%",
    "--primary": "350 78% 66%",
    "--ring": "350 78% 66%",
  },
  italian: {
    "--accent": "140 46% 54%",
    "--primary": "0 76% 66%",
    "--ring": "0 76% 66%",
  },
  chinese: {
    "--primary": "0 82% 66%",
    "--ring": "0 82% 66%",
  },
};

export function normalizeMenuTheme(value: unknown): MenuTheme {
  return value === "dark" ? "dark" : "light";
}

export function getMenuThemeStyles(
  theme: MenuTheme,
  cuisineTemplate?: RestaurantInfo["cuisineTemplate"],
): Record<string, string> {
  if (theme !== "dark") return {};
  return {
    ...DARK_THEME_VARS,
    ...(cuisineTemplate ? DARK_TEMPLATE_CONTRAST_OVERRIDES[cuisineTemplate] : undefined),
  };
}
