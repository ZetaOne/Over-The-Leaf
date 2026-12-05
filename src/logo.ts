// Over-The-Leaf logo: a cocktail glass of green juice, a leaf-shaped lime wedge on
// the rim and a straw. One SVG source, used for the app header and the favicon.

export interface LogoColors { glass: string; juice: string; juiceLight: string; leaf: string; leafVein: string; straw: string; strawStripe: string }

const DEFAULT: LogoColors = {
  glass: '#5b6b63', juice: '#3fb950', juiceLight: '#8ee09a', leaf: '#2e8b3e', leafVein: '#c9f2cf',
  straw: '#ef6f6c', strawStripe: '#ffffff',
};

export function logoSvg(c: Partial<LogoColors> = {}): string {
  const k = { ...DEFAULT, ...c };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Over-The-Leaf">
  <!-- straw (behind the glass rim, inside the drink) -->
  <g transform="rotate(24 40 22)">
    <rect x="37.5" y="1" width="5" height="34" rx="2.5" fill="${k.straw}"/>
    <path d="M37.5 7h5M37.5 14h5M37.5 21h5" stroke="${k.strawStripe}" stroke-width="2.4"/>
  </g>
  <!-- juice -->
  <path d="M14.6 19 H49.4 L32 37.5 Z" fill="${k.juice}"/>
  <path d="M14.6 19 H49.4 L46.6 22 H17.4 Z" fill="${k.juiceLight}"/>
  <circle cx="27" cy="27" r="1.6" fill="${k.juiceLight}"/>
  <circle cx="34" cy="30.5" r="1.2" fill="${k.juiceLight}"/>
  <circle cx="31" cy="24.5" r="1" fill="${k.juiceLight}"/>
  <!-- glass: bowl, stem, foot -->
  <path d="M9 13 H55 L32 38 Z" fill="none" stroke="${k.glass}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M32 38 V54" stroke="${k.glass}" stroke-width="3" stroke-linecap="round"/>
  <path d="M21 56 H43" stroke="${k.glass}" stroke-width="3.4" stroke-linecap="round"/>
  <!-- leaf-shaped lime wedge perched on the rim -->
  <g transform="rotate(-28 13 12)">
    <path d="M4 13 C6 4 16 1 24 4 C21 12 13 16 4 13 Z" fill="${k.leaf}"/>
    <path d="M6.6 11.9 C8.6 5.6 15.6 3.4 21.4 5.4 C19 11 12.8 13.6 6.6 11.9 Z" fill="${k.leafVein}"/>
    <path d="M7.4 11.4 C12 9.4 16.6 7.2 20.6 5.6 M11 10.6 L12.4 6.2 M15 9.2 L16.8 5 M11.6 10.5 L14.8 12.6 M15.4 9 L18.6 10.4" fill="none" stroke="${k.leaf}" stroke-width="0.9" stroke-linecap="round" opacity="0.75"/>
  </g>
</svg>`;
}

/** Logo element for the UI: the glass outline follows the theme so it stays visible on dark themes. */
export function logoElement(size = 24): SVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = logoSvg({ glass: 'var(--fg-2)' }).trim();
  const svg = tpl.content.firstElementChild as SVGElement;
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  return svg;
}

export const faviconDataUrl = () => 'data:image/svg+xml,' + encodeURIComponent(logoSvg());
