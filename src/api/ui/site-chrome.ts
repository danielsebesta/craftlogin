import { english } from '../../locales/en.js';
import type { DocumentHeader, DocumentNavigationItem } from './document.js';

const SOURCE_URL = 'https://github.com/danielsebesta/craftlogin';

export type SitePage = '/' | '/docs/' | '/account';

// Shared header/footer so the navbar and footer can't drift between pages.
export function siteHeader(current: SitePage): DocumentHeader {
  const strings = english.landing.navigation;
  const items: DocumentNavigationItem[] = [
    {
      current: current === '/docs/',
      href: '/docs/',
      icon: 'bookOpen',
      label: strings.documentation,
    },
    { href: SOURCE_URL, icon: 'github', label: strings.github },
    { current: current === '/account', href: '/account', icon: 'user', label: strings.account },
    { button: true, href: '/developers', icon: 'briefcase', label: strings.developers },
  ];
  return {
    brand: strings.brand,
    brandHref: '/',
    navigation: { items, label: strings.ariaLabel },
  };
}
