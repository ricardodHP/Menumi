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
  "--secondary": "222 20% 22%",
  "--secondary-foreground": "210 25% 96%",
  "--muted": "222 20% 20%",
  "--muted-foreground": "215 16% 72%",
  "--border": "222 16% 28%",
  "--input": "222 16% 28%",
  "--accent-foreground": "210 25% 96%",
  "--shadow-card": "0 2px 12px -2px hsl(0 0% 0% / 0.35)",
  "--shadow-elevated": "0 8px 30px -8px hsl(0 0% 0% / 0.55)",
};

/**
 * Conservative dark-mode adjustments per cuisine template to preserve each
 * template's hue identity while meeting WCAG AA contrast on dark surfaces.
 */
const DARK_TEMPLATE_CONTRAST_OVERRIDES: Partial<
  Record<RestaurantInfo["cuisineTemplate"], Record<string, string>>
> = {
  japanese: {
    "--accent": "220 22% 72%",
    "--primary": "350 74% 58%",
    "--ring": "350 74% 58%",
  },
  italian: {
    "--accent": "140 42% 52%",
    "--primary": "0 72% 58%",
    "--ring": "0 72% 58%",
  },
  chinese: {
    "--primary": "0 78% 58%",
    "--ring": "0 78% 58%",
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
