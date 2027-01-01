import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { FONT_FILES, fontRoute } from './fonts.js';
import { renderIcon, type IconName } from './icons.js';

export const THEME_COLOR = '#090c0e';

// The file name carries a hash of the picture, so a redrawn card is fetched again everywhere.
export const SHARE_CARD = {
  file: 'share-card-dea98022.jpg',
  height: 630,
  width: 1200,
} as const;

/** Marks a page as public: it gets a canonical address and a link preview. */
export interface PageShare {
  /** The configured issuer. Never pass an origin taken from a request. */
  readonly issuer: string;
  /** Canonical path of the page, with a leading slash. */
  readonly path: string;
}

export interface DocumentNavigationItem {
  /** Draws the item as the one button of the header instead of a text link. */
  readonly button?: boolean;
  readonly href: string;
  readonly icon?: IconName;
  readonly label: string;
  readonly current?: boolean;
}

export interface DocumentHeader {
  readonly brand: string;
  readonly brandHref?: string;
  readonly navigation?: {
    readonly label: string;
    readonly items: readonly DocumentNavigationItem[];
    readonly trailing?: string;
  };
}

export interface PageDocument {
  readonly content: string;
  readonly description?: string;
  readonly footer?: readonly string[];
  readonly headExtra?: string;
  readonly header: DocumentHeader;
  /**
   * `narrow` is the centred sign-in column in front of the portal and `wide` a reading or
   * working page. The landing page sets neither, because it draws the portal itself.
   */
  readonly layout?: 'narrow' | 'wide';
  readonly mainAttributes?: string;
  readonly mainClass: string;
  readonly script?: string | readonly string[];
  /** Only for public pages. Sign-in, consent, account and console pages leave it out. */
  readonly share?: PageShare;
  /** Markup of `renderSideNav`. It stands outside <main>, so the skip link passes it. */
  readonly sideNav?: string;
  readonly stylesheet: string;
  readonly title: string;
}

const brandWordmark =
  '<picture class="brand-wordmark"><source srcset="/assets/brand-wordmark.webp 210w, /assets/brand-wordmark-2x.webp 420w, /assets/craftlogin-title.webp 640w, /assets/craftlogin-title-2x.webp 1280w, /assets/craftlogin-title-master.webp 2048w" sizes="min(85vw, 240px)" type="image/webp"><source srcset="/assets/brand-wordmark.png 210w, /assets/brand-wordmark-2x.png 420w, /assets/craftlogin-title.png 640w, /assets/craftlogin-title-2x.png 1280w, /assets/craftlogin-title-master.png 2048w" sizes="min(85vw, 240px)" type="image/png"><img class="brand-wordmark-image" src="/assets/craftlogin-title.png" alt="CraftLogin" width="640" height="97" decoding="async"></picture>';

// Needed for the first paint; found through the stylesheet alone it arrives late and the text
// visibly reflows.
const fontPreload = [FONT_FILES.text, FONT_FILES.pixelText, FONT_FILES.pixelTextBold]
  .map(
    (file): string =>
      `\n    <link rel="preload" href="${fontRoute(file)}" as="font" type="font/woff2" crossorigin>`,
  )
  .join('');

function renderShareTags(page: PageDocument, share: PageShare): string {
  const url = new URL(share.path, share.issuer).href;
  const image = new URL(`/assets/${SHARE_CARD.file}`, share.issuer).href;
  const properties: readonly (readonly [name: string, content: string])[] = [
    ['og:type', 'website'],
    ['og:site_name', english.landing.navigation.brand],
    ['og:title', page.title],
    ...(page.description === undefined ? [] : [['og:description', page.description] as const]),
    ['og:url', url],
    ['og:image', image],
    ['og:image:type', 'image/jpeg'],
    ['og:image:width', SHARE_CARD.width.toString()],
    ['og:image:height', SHARE_CARD.height.toString()],
    ['og:image:alt', english.share.imageAlt],
  ];
  return [
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    ...properties.map(
      ([property, content]): string =>
        `<meta property="${property}" content="${escapeHtml(content)}">`,
    ),
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image:alt" content="${escapeHtml(english.share.imageAlt)}">`,
  ]
    .map((tag): string => `\n    ${tag}`)
    .join('');
}

export function renderPageDocument(page: PageDocument): string {
  const description =
    page.description === undefined
      ? ''
      : `\n    <meta name="description" content="${escapeHtml(page.description)}">`;
  const script =
    page.script === undefined
      ? ''
      : (typeof page.script === 'string' ? [page.script] : page.script)
          .map((src): string => `\n    <script src="${escapeHtml(src)}" defer></script>`)
          .join('');
  const scene =
    page.layout === 'narrow'
      ? '\n    <div class="page-scene" aria-hidden="true"><div class="page-island"></div></div>'
      : '';
  const bodyClass = page.layout === 'narrow' ? ' class="page-narrow page-backdrop"' : '';
  const shareTags = page.share === undefined ? '' : renderShareTags(page, page.share);
  const headExtra = page.headExtra === undefined ? '' : `\n    ${page.headExtra}`;
  const brandText =
    page.header.brand === 'CraftLogin' ? brandWordmark : escapeHtml(page.header.brand);
  const brand =
    page.header.brandHref === undefined
      ? `<span class="brand">${brandText}</span>`
      : `<a class="brand" href="${escapeHtml(page.header.brandHref)}">${brandText}</a>`;
  const navigationToggle =
    page.header.navigation === undefined || page.header.navigation.items.length === 0
      ? ''
      : `<input class="site-nav-toggle visually-hidden" id="site-nav-toggle" type="checkbox" aria-label="${escapeHtml(english.common.menuLabel)}">
      <label class="site-nav-button" for="site-nav-toggle">${renderIcon('menu', 'nav-icon site-nav-icon-open')}${renderIcon('close', 'nav-icon site-nav-icon-close')}</label>`;
  const navigation =
    page.header.navigation === undefined
      ? ''
      : `${navigationToggle}
      <nav class="page-nav" aria-label="${escapeHtml(page.header.navigation.label)}">
${page.header.navigation.items.map(renderNavigationItem).join('\n')}
${page.header.navigation.trailing ?? ''}
      </nav>`;
  const pageFooter = page.footer ?? [];
  const legalDisclaimer = english.common.legalDisclaimer.map(escapeHtml).join('<br>');
  const footerLinks = english.common.footerLinks
    .map((link): string => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`)
    .join('');
  const footerMeta = [
    ...pageFooter.filter((line): boolean => line.trim().length > 0).map(escapeHtml),
    legalDisclaimer,
  ]
    .map((line): string => `<p>${line}</p>`)
    .join('\n        ');
  const footer = `        <div class="footer-top">
          <a class="footer-brand" href="/"><img class="footer-brand-image" src="/assets/brand-wordmark.png" srcset="/assets/brand-wordmark.png 210w, /assets/brand-wordmark-2x.png 420w" alt="${escapeHtml(page.header.brand)}" width="132" height="20" decoding="async"></a>
          <nav class="footer-links" aria-label="${escapeHtml(english.common.footerLinksLabel)}">${footerLinks}</nav>
        </div>
        <div class="footer-meta">
        ${footerMeta}
        </div>`;

  const main = `    <main id="main" class="${escapeHtml(page.mainClass)}"${page.mainAttributes ?? ''}>
${page.content}
    </main>`;
  const body =
    page.sideNav === undefined
      ? main
      : `    <div class="container side-layout">
      ${page.sideNav}
${main}
    </div>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <meta name="theme-color" content="${THEME_COLOR}">${description}
    <title>${escapeHtml(page.title)}</title>${shareTags}${fontPreload}
    <link rel="icon" type="image/webp" href="/favicon-96x96.webp" sizes="96x96" />
    <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-title" content="CraftLogin" />
    <link rel="manifest" href="/site.webmanifest" />
    <link rel="stylesheet" href="${escapeHtml(page.stylesheet)}">${script}${headExtra}
  </head>
  <body${bodyClass}>
    <a class="skip-link" href="#main">${escapeHtml(english.common.skipToContent)}</a>${scene}
    <header class="page-header">
      <div class="page-header-inner">
        ${brand}${navigation}
      </div>
    </header>
${body}
    <footer class="page-footer">
      <div class="page-footer-inner">
${footer}
      </div>
    </footer>
  </body>
</html>`;
}

function renderNavigationItem(item: DocumentNavigationItem): string {
  const className = item.button === true ? 'button button-secondary' : 'page-nav-link';
  const current = item.current === true ? ' aria-current="page"' : '';
  const icon = item.icon === undefined ? '' : renderIcon(item.icon, 'nav-icon');
  return `        <a class="${className}" href="${escapeHtml(item.href)}"${current}>${icon}${escapeHtml(item.label)}</a>`;
}
