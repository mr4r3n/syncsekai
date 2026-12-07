/** The public stats card: an SVG image for a README or a profile, from figures the service counted. */
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

export interface StatsCardData {
  username: string;
  /** Images as data: URIs (an <img> SVG may not load anything from outside). */
  avatar: string | null;
  background: string | null;
  month: Date;
  monthEpisodes: number;
  monthMinutes: number;
  totalEpisodes: number;
  totalShows: number;
  favorite: { title: string; cover: string | null } | null;
}

const TEXT = {
  en: { episodes: 'episodes', hours: 'hours', month: 'this month', total: 'in total', anime: 'anime', favorite: 'Favorite of the month', none: 'Nothing watched yet this month', locale: 'en-GB' },
  es: { episodes: 'episodios', hours: 'horas', month: 'este mes', total: 'en total', anime: 'animes', favorite: 'Favorito del mes', none: 'Aún no has visto nada este mes', locale: 'es-ES' },
};

const ACCENT = '#ff6b4a';

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Splits a title into at most two lines of about `max` characters, at spaces. */
function twoLines(title: string, max: number): string[] {
  if (title.length <= max) return [title];
  const cut = title.lastIndexOf(' ', max);
  const first = cut > max / 2 ? title.slice(0, cut) : title.slice(0, max);
  return [first, clip(title.slice(first.length).trim(), max)];
}

// The site's fonts, embedded once: an <img> SVG cannot fetch them.
let fontCss: string | null = null;
function fonts(): string {
  if (fontCss == null) {
    const face = (family: string, file: string, weight: string) => {
      try {
        const data = fs.readFileSync(path.join(__dirname, 'card-fonts', file)).toString('base64');
        return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
      } catch {
        return ''; // without the file the card falls back to system fonts
      }
    };
    fontCss = face('Outfit', 'outfit-latin.woff2', '700') + face('Jakarta', 'plus-jakarta-sans-latin.woff2', '400 800');
  }
  return fontCss;
}

export function renderStatsCard(d: StatsCardData, lang: 'en' | 'es' = 'en'): string {
  const t = TEXT[lang];
  const W = 640;
  const H = 230;
  const monthLabel = d.month.toLocaleDateString(t.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const stats = [
    { value: String(d.monthEpisodes), unit: t.episodes },
    { value: String(Math.round(d.monthMinutes / 60)), unit: t.hours },
    { value: String(d.totalEpisodes), unit: t.episodes },
    { value: String(d.totalShows), unit: t.anime },
  ];
  const initial = escapeXml((d.username.trim()[0] || '?').toUpperCase());

  const avatar = d.avatar
    ? `<image href="${d.avatar}" x="24" y="24" width="64" height="64" clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="56" cy="56" r="32" fill="#27272a"/><text x="56" y="67" text-anchor="middle" class="name" fill="${ACCENT}">${initial}</text>`;

  // Two pairs under one heading each, so every label fits on one line.
  const statBlocks =
    [t.month, t.total].map((h, g) => `<text x="${24 + g * 216}" y="122" class="cap dim">${escapeXml(h.toUpperCase())}</text>`).join('') +
    stats
      .map(
        (s, i) =>
          `<g transform="translate(${24 + i * 108} 132)"><rect width="98" height="68" rx="10" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".08"/>` +
          `<text x="12" y="34" class="val">${escapeXml(s.value)}</text>` +
          `<text x="12" y="54" class="lab">${escapeXml(clip(s.unit, 14))}</text></g>`,
      )
      .join('');

  let favorite = '';
  if (d.favorite) {
    const lines = twoLines(d.favorite.title, 19);
    favorite =
      `<text x="474" y="40" class="cap">${escapeXml(t.favorite.toUpperCase())}</text>` +
      (d.favorite.cover
        ? `<image href="${d.favorite.cover}" x="474" y="52" width="76" height="108" clip-path="url(#cv)" preserveAspectRatio="xMidYMid slice"/>`
        : `<rect x="474" y="52" width="76" height="108" rx="8" fill="#27272a"/>`) +
      lines.map((l, i) => `<text x="474" y="${180 + i * 17}" class="fav">${escapeXml(l)}</text>`).join('');
  } else {
    favorite = `<text x="474" y="40" class="cap">${escapeXml(t.favorite.toUpperCase())}</text>` + twoLines(t.none, 22).map((l, i) => `<text x="474" y="${62 + i * 15}" class="lab">${escapeXml(l)}</text>`).join('');
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(`${d.username} · SyncSekai`)}">
<defs>
<style>${fonts()}
.name{font:700 26px Outfit,'Segoe UI',sans-serif;fill:#fafafa}
.sub{font:500 12.5px Jakarta,'Plus Jakarta Sans','Segoe UI',sans-serif;fill:#a1a1aa}
.val{font:700 26px Outfit,'Segoe UI',sans-serif;fill:#fafafa}
.lab{font:500 10.5px Jakarta,'Plus Jakarta Sans','Segoe UI',sans-serif;fill:#a1a1aa}
.cap{font:800 9.5px Jakarta,'Plus Jakarta Sans','Segoe UI',sans-serif;fill:${ACCENT};letter-spacing:.08em}
.fav{font:700 12.5px Jakarta,'Plus Jakarta Sans','Segoe UI',sans-serif;fill:#fafafa}
.brand{font:700 13px Outfit,'Segoe UI',sans-serif;fill:#fafafa}
.dim{fill:#a1a1aa}
</style>
<clipPath id="card"><rect width="${W}" height="${H}" rx="16"/></clipPath>
<clipPath id="av"><circle cx="56" cy="56" r="32"/></clipPath>
<clipPath id="cv"><rect x="474" y="52" width="76" height="108" rx="8"/></clipPath>
<linearGradient id="shade" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#09090b" stop-opacity=".94"/><stop offset=".65" stop-color="#09090b" stop-opacity=".82"/><stop offset="1" stop-color="#09090b" stop-opacity=".6"/></linearGradient>
<radialGradient id="glow" cx="0" cy="0" r="1" gradientTransform="translate(40 20) scale(420 260)"><stop offset="0" stop-color="${ACCENT}" stop-opacity=".22"/><stop offset="1" stop-color="${ACCENT}" stop-opacity="0"/></radialGradient>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="#09090b"/>
${d.background ? `<image href="${d.background}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>` : ''}
<rect width="${W}" height="${H}" fill="url(#shade)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>
</g>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="15.5" fill="none" stroke="#ffffff" stroke-opacity=".1"/>
<circle cx="56" cy="56" r="34" fill="none" stroke="${ACCENT}" stroke-width="2"/>
${avatar}
<text x="104" y="54" class="name">${escapeXml(clip(d.username, 22))}</text>
<text x="104" y="76" class="sub">${escapeXml(monthLabel)}</text>
${statBlocks}
${favorite}
<text x="${W - 24}" y="${H - 18}" text-anchor="end" class="brand">Sync<tspan fill="${ACCENT}">Sekai</tspan></text>
</svg>`;
}

// librsvg (inside sharp) ignores @font-face: the PNG takes the same fonts as TTF through card-fonts/png/fonts.conf,
// which the Dockerfile sets as FONTCONFIG_FILE. Without it the PNG uses whatever fonts the system has.
/** The card as a PNG at twice its size, for places that do not show SVG (Discord, link previews, forums). */
export function statsCardPng(svg: string): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: 144 }).png({ compressionLevel: 9 }).toBuffer();
}
