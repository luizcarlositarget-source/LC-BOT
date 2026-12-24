import { useSyncExternalStore } from 'react';
import { api } from './api';
import { brandVars } from './brandColors';

export interface Brand { companyName: string | null; primaryColor: string | null; accentColor: string | null; logo: string | null; symbol: string | null }
export const DEFAULT_COLORS = { primary: '#0f766e', accent: '#2dd4bf' };

let brand: Brand = { companyName: null, primaryColor: null, accentColor: null, logo: null, symbol: null };
const listeners = new Set<() => void>();
const LC_ICON = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='#0f766e'/><text x='16' y='21' font-size='13' font-family='Arial' font-weight='bold' fill='white' text-anchor='middle'>LC</text></svg>")}`;

function cssFor(b: Brand) {
  if (!b.primaryColor && !b.accentColor) return ''; // sem cores próprias: tema padrão do LC BOT
  const v = brandVars(b.primaryColor || DEFAULT_COLORS.primary, b.accentColor || DEFAULT_COLORS.accent);
  const rule = (o: Record<string, string>) => Object.entries(o).map(([k, c]) => `${k}:${c}`).join(';');
  return `:root{${rule(v.light)}}:root[data-theme="dark"]{${rule(v.dark)}}`;
}

export function applyBrand(b: Brand) {
  brand = b;
  let style = document.getElementById('brand-colors');
  if (!style) { style = document.createElement('style'); style.id = 'brand-colors'; document.body.appendChild(style); }
  style.textContent = cssFor(b);
  document.title = b.companyName ? `LC BOT · ${b.companyName}` : 'LC BOT';
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', b.symbol || LC_ICON);
  listeners.forEach(f => f());
}

export async function loadBrand() {
  try { applyBrand(await api<Brand>('/company/branding')); } catch { /* sem servidor: fica a marca padrão */ }
}

export const useBrand = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => brand);
