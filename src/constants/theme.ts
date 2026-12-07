/**
 * App colors. Same values as tailwind.config.js, for places that need a
 * hex string in code (shadows, spinners, switches, pickers).
 */
export const colors = {
  brand: "#563517", // coffee brown: buttons, headers, selected
  brandDark: "#3d2510", // pressed / headings
  switchOn: "#c8a888", // light tan: switch track when ON
  brandLight: "#86613f",
  brandSoft: "#f3ebe2", // very light brown fill
  mist: "#e9e4de", // screen background (warm grey)
  mistDark: "#d4ccc2", // borders
  mistLight: "#f6f3ef", // input background
  white: "#ffffff",
  text: "#2e2117",
  textMuted: "#756555",
  cream: "#f7f1ea", // warm page background (login)
  latte: "#efe3d6", // soft latte fill
  caramel: "#c8a888", // warm highlight
  placeholder: "#563517",
  danger: "#b42318",
} as const;

export const cardShadow = {
  shadowColor: colors.brandDark,
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};
