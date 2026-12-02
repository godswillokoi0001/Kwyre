import type { ThemeId } from "@/lib/types";

export interface ThemePalette {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  rule: string;
  soft: string;
}

/** Exact hex values for generated SVG framework diagrams and print CSS. */
export const THEME_SVG_PALETTE: Record<ThemeId, ThemePalette> = {
  editorial_serif: {
    paper: "#FBF7EF",
    ink: "#1E1B16",
    muted: "#6E6457",
    accent: "#8C5A2B",
    rule: "#E1D5C1",
    soft: "#F3EADB",
  },
  modern_minimal: {
    paper: "#FFFFFF",
    ink: "#111214",
    muted: "#5C5F5B",
    accent: "#0F6E4F",
    rule: "#E2E2DC",
    soft: "#F3F5F2",
  },
  bold_playbook: {
    paper: "#F3F5F2",
    ink: "#12201A",
    muted: "#52645A",
    accent: "#0F6E4F",
    rule: "#CBD8D0",
    soft: "#E4EDE7",
  },
};

export function paletteFor(theme: ThemeId): ThemePalette {
  return THEME_SVG_PALETTE[theme] ?? THEME_SVG_PALETTE.editorial_serif;
}
