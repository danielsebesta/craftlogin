import type { ManagedApp } from '../../developers/app-management.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderCopyButton } from '../ui/copy-button.js';
import { renderFace } from './markup.js';
import { developerPath } from './paths.js';

export interface Fact {
  readonly label: string;
  /** Trusted markup. */
  readonly value: string;
}

export function renderFacts(facts: readonly Fact[]): string {
  return `<dl class="summary-list">
${facts
  .map(
    (fact): string => `            <div>
              <dt>${escapeHtml(fact.label)}</dt>
              <dd>${fact.value}</dd>
            </div>`,
  )
  .join('\n')}
          </dl>`;
}

export function nameFact(app: Pick<ManagedApp, 'name'>): Fact {
  return { label: english.developer.app.nameLabel, value: `<bdi>${escapeHtml(app.name)}</bdi>` };
}

export function clientIdFact(app: Pick<ManagedApp, 'clientId'>): Fact {
  return {
    label: english.developer.app.clientIdLabel,
    value: `<code>${escapeHtml(app.clientId)}</code>`,
  };
}

/** The page has to ask the shell for the copy script, or the button stays hidden. */
function renderCopyField(id: string, value: string, subject: string): string {
  return `<div class="console-copy"><code id="${id}">${escapeHtml(value)}</code>${renderCopyButton({ subject, target: `#${id}` })}</div>`;
}

export function copyableClientIdFact(app: Pick<ManagedApp, 'clientId'>): Fact {
  const label = english.developer.app.clientIdLabel;
  return { label, value: renderCopyField('client-id', app.clientId, label) };
}

/** The only moment a secret is readable. */
export function newSecretFact(clientSecret: string): Fact {
  const strings = english.developer.app;
  return {
    label: strings.newSecretLabel,
    value: renderCopyField('client-secret', clientSecret, strings.secretLabel),
  };
}

/** Offers line breaks inside the path only, so the host stays in one piece wherever it fits. */
function renderUri(uri: string): string {
  const pathStart = uri.indexOf('/', uri.indexOf('://') + 3);
  if (pathStart === -1) {
    return escapeHtml(uri);
  }
  const path = uri.slice(pathStart).split(/(?<=[/?&])/u);
  return `${escapeHtml(uri.slice(0, pathStart))}${path.map(escapeHtml).join('<wbr>')}`;
}

export function redirectUrisFact(app: Pick<ManagedApp, 'redirectUris'>): Fact {
  const items = app.redirectUris
    .map((uri): string => `<li><code>${renderUri(uri)}</code></li>`)
    .join('');
  return {
    label: english.developer.app.redirectLabel,
    value: `<ul class="console-uris">${items}</ul>`,
  };
}

/** For administrators. The full UUID stays readable, because a name can change hands. */
export function ownerFact(app: ManagedApp, ownerName: string | undefined): Fact {
  const strings = english.developer.app;
  if (app.ownerUuid === undefined) {
    return { label: strings.ownerLabel, value: escapeHtml(strings.noOwner) };
  }
  const uuid = `<code>${escapeHtml(app.ownerUuid)}</code>`;
  const link = `<a href="${developerPath(app.ownerUuid)}">${ownerName === undefined ? uuid : escapeHtml(ownerName)}</a>`;
  return {
    label: strings.ownerLabel,
    value: `<div class="console-owner">${renderFace(app.ownerUuid)}<div>${link}${ownerName === undefined ? '' : uuid}</div></div>`,
  };
}
