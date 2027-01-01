import { english } from '../locales/en.js';
import { escapeHtml } from './html.js';
import { highlightCode } from './ui/code-highlight.js';
import { renderCopyButton } from './ui/copy-button.js';
import { renderPageDocument, type PageShare } from './ui/document.js';
import { renderIcon } from './ui/icons.js';
import { DEMO_PLAYER, formatShowcaseCaption, type DemoPlayer } from './demo-players.js';
import { renderLinkedText } from './ui/linked-text.js';
import { renderSideNav, type SideNavItem } from './ui/side-nav.js';
import { siteHeader } from './ui/site-chrome.js';
import { renderTitleRow } from './ui/title-row.js';

export interface DocsPageInput {
  readonly demoPlayer?: DemoPlayer;
  readonly share?: PageShare;
}

// Each ID names a group of strings and the section it fills. The links of the sidebar take their
// words from the same headings, so a link and the section it leads to cannot differ.
const SECTIONS = [
  'quickstart',
  'flow',
  'claims',
  'sessions',
  'api',
  'avatars',
  'security',
] as const;

const QUICKSTART_ICONS = ['briefcase', 'link', 'user'] as const;

// Capeless players would render an empty image, so the gallery skips cape views.
const CAPE_TEXTURE_VIEWS = new Set(['cape', 'elytra', 'wings']);

function codeBlock(code: string, label: string, id?: string): string {
  const idAttribute = id === undefined ? '' : ` id="${id}"`;
  return `<pre class="code-block docs-code" tabindex="0" aria-label="${escapeHtml(label)}"><code${idAttribute}>${highlightCode(code)}</code></pre>`;
}

function copyableCodeBlock(id: string, heading: string, code: string): string {
  return `<div class="docs-code-head">
            <h3>${escapeHtml(heading)}</h3>
            ${renderCopyButton({ subject: heading, target: `#${id}` })}
          </div>
          ${codeBlock(code, heading, id)}
          <p class="docs-code-note">${escapeHtml(english.docs.quickstart.placeholderNote)}</p>`;
}

function renderDefinitionTable(
  headings: { readonly name: string; readonly value: string },
  rows: readonly { readonly detail: string; readonly name: string }[],
): string {
  return `<table class="table docs-definition-table">
            <thead><tr><th scope="col">${escapeHtml(headings.name)}</th><th scope="col">${escapeHtml(headings.value)}</th></tr></thead>
            <tbody>
${rows
  .map(
    (row): string =>
      `              <tr><th scope="row"><code>${escapeHtml(row.name)}</code></th><td>${escapeHtml(row.detail)}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>`;
}

// The rows are stacked on small screens. Changing `display` drops the implicit table
// semantics in some browsers, so the roles are written out.
function renderEndpointTable(
  endpoints: readonly { readonly detail: string; readonly method: string; readonly path: string }[],
  label: string,
): string {
  const strings = english.docs.api;
  return `<table class="table docs-endpoints" role="table" aria-label="${escapeHtml(label)}">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">${escapeHtml(strings.methodHeading)}</th>
                <th scope="col" role="columnheader">${escapeHtml(strings.endpointHeading)}</th>
                <th scope="col" role="columnheader">${escapeHtml(strings.purposeHeading)}</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
${endpoints
  .map(
    (endpoint): string => `              <tr role="row">
                <td role="cell"><span class="method">${escapeHtml(endpoint.method)}</span></td>
                <th scope="row" role="rowheader"><code>${escapeHtml(endpoint.path)}</code></th>
                <td role="cell">${escapeHtml(endpoint.detail)}</td>
              </tr>`,
  )
  .join('\n')}
            </tbody>
          </table>`;
}

export function renderDocsPage(input: DocsPageInput = {}): string {
  const strings = english.docs;
  const demoPlayer = input.demoPlayer ?? DEMO_PLAYER;

  return renderPageDocument({
    content: `        ${renderTitleRow({ heading: strings.title, lead: strings.description })}
        <section class="docs-section" id="quickstart" aria-labelledby="quickstart-heading">
          <h2 class="icon-heading" id="quickstart-heading">${renderIcon('code', 'heading-icon')}${escapeHtml(strings.quickstart.heading)}</h2>
          <p>${escapeHtml(strings.quickstart.intro)}</p>
          <ol class="docs-steps">
${strings.quickstart.steps
  .map(
    (step, index): string => `            <li>
              ${renderIcon(QUICKSTART_ICONS[index] ?? 'check', 'list-icon')}
              <div>
                <h3>${escapeHtml(step.title)}</h3>
                <p>${renderLinkedText(step.detail, { consoleLink: { href: '/developers', label: strings.quickstart.consoleLinkLabel } })}</p>
              </div>
            </li>`,
  )
  .join('\n')}
          </ol>
          ${copyableCodeBlock('docs-configuration', strings.quickstart.configurationHeading, strings.quickstart.configurationCode)}
          <p class="notice">${escapeHtml(strings.quickstart.libraryNotice)}</p>
        </section>

        <section class="docs-section" id="flow" aria-labelledby="flow-heading">
          <h2 class="icon-heading" id="flow-heading">${renderIcon('login', 'heading-icon')}${escapeHtml(strings.flow.heading)}</h2>
          <p>${escapeHtml(strings.flow.intro)}</p>
          ${copyableCodeBlock('docs-authorization-request', strings.flow.authorizeHeading, strings.flow.authorizeCode)}
          <h3>${escapeHtml(strings.flow.callbackHeading)}</h3>
          <p>${escapeHtml(strings.flow.callbackText)}</p>
          <h3>${escapeHtml(strings.flow.tokenHeading)}</h3>
          ${codeBlock(strings.flow.tokenCode, strings.flow.tokenHeading)}
          <p class="notice">${escapeHtml(strings.flow.confidentialNote)}</p>
        </section>

        <section class="docs-section" id="claims" aria-labelledby="claims-heading">
          <h2 class="icon-heading" id="claims-heading">${renderIcon('info', 'heading-icon')}${escapeHtml(strings.claims.heading)}</h2>
          <p>${escapeHtml(strings.claims.intro)}</p>
          <div class="docs-columns">
            ${renderDefinitionTable(
              { name: strings.claims.scopeHeading, value: strings.claims.purposeHeading },
              strings.claims.scopes,
            )}
            ${renderDefinitionTable(
              { name: strings.claims.claimHeading, value: strings.claims.valueHeading },
              strings.claims.claims,
            )}
          </div>
          <h3>${escapeHtml(strings.claims.exampleHeading)}</h3>
          ${codeBlock(strings.claims.exampleCode, strings.claims.exampleHeading)}
        </section>

        <section class="docs-section" id="sessions" aria-labelledby="sessions-heading">
          <h2 class="icon-heading" id="sessions-heading">${renderIcon('key', 'heading-icon')}${escapeHtml(strings.sessions.heading)}</h2>
          <p>${escapeHtml(strings.sessions.intro)}</p>
          <dl class="docs-topics">
${strings.sessions.items
  .map(
    (item): string =>
      `            <div><dt>${escapeHtml(item.title)}</dt><dd>${escapeHtml(item.detail)}</dd></div>`,
  )
  .join('\n')}
          </dl>
        </section>

        <section class="docs-section" id="api" aria-labelledby="api-heading">
          <h2 class="icon-heading" id="api-heading">${renderIcon('server', 'heading-icon')}${escapeHtml(strings.api.heading)}</h2>
          <p>${escapeHtml(strings.api.intro)}</p>
${strings.api.groups
  .map(
    (
      group,
      index,
    ): string => `          <h3 class="icon-heading">${renderIcon(index === 0 ? 'link' : 'users', 'heading-icon')}${escapeHtml(group.heading)}</h3>
          ${renderEndpointTable(group.endpoints, group.heading)}`,
  )
  .join('\n')}
          <p>${escapeHtml(strings.api.openApiText)} <a href="/openapi.yaml">${escapeHtml(strings.api.openApiAction)}</a></p>
        </section>

        <section class="docs-section" id="avatars" aria-labelledby="avatars-heading">
          <h2 class="icon-heading" id="avatars-heading">${renderIcon('image', 'heading-icon')}${escapeHtml(strings.avatars.heading)}</h2>
          <p>${escapeHtml(strings.avatars.intro)}</p>
          ${codeBlock(strings.avatars.template, strings.avatars.heading)}
          ${renderDefinitionTable(
            { name: strings.avatars.parameterHeading, value: strings.avatars.valueHeading },
            strings.avatars.parameters,
          )}
          <ul class="avatar-showcase">
${strings.avatars.views
  .filter((view): boolean => demoPlayer.hasCape !== false || !CAPE_TEXTURE_VIEWS.has(view.name))
  .map(
    (view): string => `            <li class="avatar-card">
              <img src="/api/avatars/${encodeURIComponent(demoPlayer.uuid)}/${view.name}" alt="${escapeHtml(strings.avatars.exampleAlt)}: ${escapeHtml(view.name)}" width="128" height="128" loading="lazy" decoding="async">
              <h3><code>${escapeHtml(view.name)}</code></h3>
              <p>${escapeHtml(view.detail)}</p>
            </li>`,
  )
  .join('\n')}
          </ul>
          <p class="avatar-credit">${escapeHtml(formatShowcaseCaption(strings.avatars.showcaseCaption, demoPlayer))}</p>
        </section>

        <section class="docs-section" id="security" aria-labelledby="security-heading">
          <h2 class="icon-heading" id="security-heading">${renderIcon('shield', 'heading-icon')}${escapeHtml(strings.security.heading)}</h2>
          <p>${escapeHtml(strings.security.intro)}</p>
          <ol class="security-list">
${strings.security.items
  .map(
    (item): string =>
      `            <li>${renderIcon('check', 'list-icon')}<span>${escapeHtml(item)}</span></li>`,
  )
  .join('\n')}
          </ol>
        </section>`,
    description: strings.description,
    header: siteHeader('/docs/'),
    layout: 'wide',
    mainClass: 'reading',
    script: ['/assets/docs-scrollspy.js', '/assets/copy-button.js'],
    ...(input.share === undefined ? {} : { share: input.share }),
    sideNav: renderSideNav(strings.tableOfContents, [
      {
        heading: strings.tableOfContents,
        items: SECTIONS.map((id): SideNavItem => ({ href: `#${id}`, label: strings[id].heading })),
      },
    ]),
    stylesheet: '/assets/docs.css',
    title: strings.title,
  });
}
