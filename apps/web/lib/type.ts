/**
 * Fitting big type to the screen. The display font has a width axis from 50% to 150%, so instead
 * of shrinking a long score we squeeze it, and instead of padding a short one we stretch it.
 * The height never changes and the line always fills the space.
 *
 * Widths of each letter in thousandths of an em at both ends of the axis, measured in Chrome from
 * Anybody Black. Being plain numbers, they work on the server too, so nothing moves on load.
 */
const NARROW_AND_WIDE: Record<string, [narrow: number, wide: number]> = {
  '0': [373, 971],
  '1': [328, 941],
  '2': [372, 1005],
  '3': [366, 1001],
  '4': [402, 955],
  '5': [366, 989],
  '6': [366, 1003],
  '7': [322, 903],
  '8': [367, 984],
  '9': [366, 1009],
  '/': [278, 840],
  ' ': [100, 425],
  A: [380, 1195],
  B: [372, 1097],
  C: [371, 1084],
  D: [371, 1085],
  E: [251, 962],
  F: [250, 877],
  G: [373, 1134],
  H: [372, 1128],
  I: [187, 513],
  J: [369, 1087],
  K: [383, 1025],
  L: [254, 853],
  M: [605, 1408],
  N: [481, 1258],
  O: [369, 1130],
  P: [373, 1033],
  Q: [369, 1130],
  R: [376, 1074],
  S: [375, 1100],
  T: [311, 1069],
  U: [373, 1137],
  V: [386, 1116],
  W: [609, 1610],
  X: [404, 1102],
  Y: [399, 1143],
  Z: [255, 998],
};
const UNKNOWN: [number, number] = [380, 1100];

export interface Fit {
  /** Percent, for font-stretch. */
  stretch: number;
  /** Only below 1 when even the narrowest letters are too wide. */
  scale: number;
}

/** How to make `text` fill `room`, which is the free width divided by the font size. */
export function fit(text: string, room: number): Fit {
  let narrow = 0;
  let wide = 0;
  for (const letter of text) {
    const [n, w] = NARROW_AND_WIDE[letter] ?? UNKNOWN;
    narrow += n / 1000;
    wide += w / 1000;
  }
  const share = (room - narrow) / (wide - narrow);
  return {
    stretch: Math.round(Math.min(150, Math.max(50, 50 + share * 100))),
    scale: Math.min(1, room / narrow),
  };
}
