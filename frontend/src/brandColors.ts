/** Deriva as cores da interface a partir das duas cores da empresa, garantindo leitura mesmo com cores muito claras ou escuras. */
type RGB = [number, number, number];
const parse = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
const hex = (c: RGB) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number) => {
  const [x, y] = [parse(a), parse(b)];
  return hex(x.map((v, i) => v + (y[i] - v) * t) as RGB);
};
const luminance = (h: string) => {
  const [r, g, b] = parse(h).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Aproxima `color` de `toward` até ter contraste mínimo com `against`. */
export function ensureContrast(color: string, against: string, toward: string, min: number) {
  for (let t = 0; t < 1; t += 0.05) {
    const c = mix(color, toward, t);
    if (contrast(c, against) >= min) return c;
  }
  return toward;
}

const DARK_SURFACE = '#142023';

export function brandVars(primary: string, accent: string) {
  const main = ensureContrast(primary, '#ffffff', '#000000', 4.5);
  const bright = ensureContrast(accent, DARK_SURFACE, '#ffffff', 4.5);
  const sidebar = ensureContrast(primary, '#ffffff', '#000000', 9);
  return {
    light: {
      '--primary': main, '--primary-text': '#ffffff', '--primary-soft': mix(accent, '#ffffff', 0.88),
      '--bubble-out': mix(accent, '#ffffff', 0.83), '--chat-bg': mix(primary, '#ffffff', 0.93),
      '--sidebar': sidebar, '--sidebar-text': mix(primary, '#ffffff', 0.82), '--brand-accent': accent, '--login-from': mix(accent, primary, 0.35),
    },
    dark: {
      '--primary': bright, '--primary-text': ensureContrast(primary, bright, '#000000', 4.5), '--primary-soft': mix(accent, DARK_SURFACE, 0.75),
      '--bubble-out': mix(accent, DARK_SURFACE, 0.68),
      '--sidebar': mix(sidebar, '#000000', 0.6), '--sidebar-text': mix(primary, '#ffffff', 0.7), '--brand-accent': accent, '--login-from': mix(accent, '#000000', 0.55),
    },
  };
}
