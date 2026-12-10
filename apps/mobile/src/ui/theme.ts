// Shared visual tokens for the field screens. Touch targets stay at 48+ dp.
export const colors = {
  ink: "#0b1b2b",
  inkSoft: "#334155",
  inkMuted: "#64748b",
  paper: "#f4f7fb",
  card: "#ffffff",
  border: "#dde5ef",
  teal: "#0f766e",
  tealSoft: "#ccfbf1",
  tealStrong: "#0d9488",
  amber: "#b45309",
  amberSoft: "#fef3c7",
  amberBorder: "#f5c26b",
  red: "#b91c1c",
  redSoft: "#fee2e2",
  green: "#15803d",
  greenSoft: "#dcfce7",
  slateSoft: "#e2e8f0",
  white: "#ffffff",
  disabled: "#cbd5e1",
  disabledText: "#64748b",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  pill: 999,
} as const;
