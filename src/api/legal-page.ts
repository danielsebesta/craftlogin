import { english } from '../locales/en.js';
import { escapeHtml } from './html.js';
import { renderPageDocument, type PageShare } from './ui/document.js';
import { renderLinkedText, type TextLink } from './ui/linked-text.js';
import { siteHeader } from './ui/site-chrome.js';
import { renderTitleRow } from './ui/title-row.js';

export type LegalPageKind = 'privacy' | 'terms';

export interface LegalPageInput {
  readonly share?: PageShare;
}

interface LegalSectionStrings {
  readonly heading: string;
  readonly items?: readonly string[] | undefined;
  readonly paragraphs?: readonly string[] | undefined;
}

interface LegalPageStrings {
  readonly description: string;
  readonly intro: string;
  readonly sections: readonly LegalSectionStrings[];
  readonly title: string;
}

// One renderer for both pages so structure can't drift; only content differs.
const LEGAL_PAGES: Record<LegalPageKind, LegalPageStrings> = {
  privacy: english.legal.privacy,
  terms: english.legal.terms,
};

const LEGAL_LINKS: Readonly<Record<string, TextLink>> = {
  accountLink: { href: '/account', label: english.legal.accountLinkLabel },
  contact: {
    href: `mailto:${english.common.contactAddress}`,
    label: english.common.contactAddress,
  },
};

function renderSection(kind: LegalPageKind, index: number, section: LegalSectionStrings): string {
  const headingId = `${kind}-section-${String(index + 1)}`;
  const blocks: string[] = (section.paragraphs ?? []).map(
    (paragraph): string => `          <p>${renderLinkedText(paragraph, LEGAL_LINKS)}</p>`,
  );
  if (section.items !== undefined && section.items.length > 0) {
    blocks.push(
      `          <ul class="legal-list">\n${section.items
        .map((item): string => `            <li>${renderLinkedText(item, LEGAL_LINKS)}</li>`)
        .join('\n')}\n          </ul>`,
    );
  }

  return `        <section class="legal-section" aria-labelledby="${headingId}">
          <h2 id="${headingId}">${escapeHtml(section.heading)}</h2>
${blocks.join('\n')}
        </section>`;
}

export function renderLegalPage(kind: LegalPageKind, input: LegalPageInput = {}): string {
  const strings = LEGAL_PAGES[kind];
  return renderPageDocument({
    content: `      <article class="legal-page reading">
        ${renderTitleRow({ heading: strings.title, lead: strings.intro })}
        <p class="legal-updated">${escapeHtml(english.legal.lastUpdated)}</p>
${strings.sections.map((section, index): string => renderSection(kind, index, section)).join('\n')}
      </article>`,
    description: strings.description,
    header: siteHeader('/'),
    layout: 'wide',
    mainClass: 'container section',
    ...(input.share === undefined ? {} : { share: input.share }),
    stylesheet: '/assets/legal.css',
    title: `${english.landing.navigation.brand} · ${strings.title}`,
  });
}
