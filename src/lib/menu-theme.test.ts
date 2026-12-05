import { describe, expect, it } from "vitest";
import type { RestaurantInfo } from "@/data/restaurant";
import { getTemplateStyles } from "@/lib/templates";
import { MENU_THEMES, getMenuThemeStyles, normalizeMenuTheme } from "./menu-theme";

/** Root CSS defaults from src/index.css used as fallback when a template omits a token. */
const ROOT_DEFAULT_VARS: Record<string, string> = {
  "--background": "30 33% 97%",
  "--foreground": "20 20% 12%",
  "--card": "30 25% 95%",
  "--primary": "16 80% 55%",
  "--primary-foreground": "0 0% 100%",
  "--secondary": "35 60% 92%",
  "--secondary-foreground": "20 20% 20%",
  "--muted": "30 15% 90%",
  "--muted-foreground": "20 10% 50%",
  "--accent": "45 80% 58%",
  "--accent-foreground": "20 20% 12%",
};

function hslTokenToRelativeLuminance(hslToken: string): number {
  const [h, sRaw, lRaw] = hslToken.replace(/%/g, "").trim().split(/\s+/).map(Number);
  const s = sRaw / 100;
  const l = lRaw / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];

  const [r, g, b] = rgb.map((channel) => {
    const v = channel + m;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(tokenA: string, tokenB: string): number {
  const lumA = hslTokenToRelativeLuminance(tokenA);
  const lumB = hslTokenToRelativeLuminance(tokenB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

const ALL_TEMPLATES: RestaurantInfo["cuisineTemplate"][] = [
  "generic",
  "mexican",
  "italian",
  "chinese",
  "japanese",
];

describe("normalizeMenuTheme", () => {
  it("accepts claro y oscuro and defaults legacy values to light", () => {
    expect(normalizeMenuTheme("light")).toBe("light");
    expect(normalizeMenuTheme("dark")).toBe("dark");
    expect(normalizeMenuTheme(undefined)).toBe("light");
    expect(normalizeMenuTheme("unknown")).toBe("light");
  });

  it("exposes the two owner-facing choices", () => {
    expect(MENU_THEMES.map((theme) => theme.value)).toEqual(["light", "dark"]);
  });
});

describe("getMenuThemeStyles", () => {
  it("keeps light as the existing theme and provides readable dark semantic colors", () => {
    expect(getMenuThemeStyles("light")).toEqual({});
    expect(getMenuThemeStyles("dark")).toMatchObject({
      "--background": "222 30% 10%",
      "--foreground": "210 25% 96%",
      "--card": "222 24% 14%",
      "--primary-foreground": "222 30% 10%",
      "--accent-foreground": "222 30% 10%",
      "--muted-foreground": "215 16% 72%",
      "--border": "222 16% 28%",
    });
  });

  it("leaves light mode untouched for all cuisine templates", () => {
    for (const template of ALL_TEMPLATES) {
      expect(getMenuThemeStyles("light", template)).toEqual({});
    }
  });

  it.each(ALL_TEMPLATES)(
    "meets >= 4.5:1 contrast across key dark-mode token pairs for %s template (A04)",
    (template) => {
      const composed: Record<string, string> = {
        ...ROOT_DEFAULT_VARS,
        ...getTemplateStyles(template).vars,
        ...getMenuThemeStyles("dark", template),
      };

      // Primary action buttons: primary background + primary-foreground text
      expect(contrastRatio(composed["--primary"], composed["--primary-foreground"])).toBeGreaterThanOrEqual(4.5);

      // Primary text (prices, links) over dark page background and card surfaces
      expect(contrastRatio(composed["--primary"], composed["--background"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(composed["--primary"], composed["--card"])).toBeGreaterThanOrEqual(4.5);

      // Accent text/icons over dark page background and card surfaces
      expect(contrastRatio(composed["--accent"], composed["--background"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(composed["--accent"], composed["--card"])).toBeGreaterThanOrEqual(4.5);

      // Accent surfaces (outline/ghost hover, active chips) with accent-foreground text
      expect(contrastRatio(composed["--accent"], composed["--accent-foreground"])).toBeGreaterThanOrEqual(4.5);

      // Base text and muted text over dark surfaces
      expect(contrastRatio(composed["--foreground"], composed["--background"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(composed["--muted-foreground"], composed["--background"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(composed["--muted-foreground"], composed["--card"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(composed["--muted-foreground"], composed["--muted"])).toBeGreaterThanOrEqual(4.5);
    },
  );
});
