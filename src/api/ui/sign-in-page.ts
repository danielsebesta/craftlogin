import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderAppTile } from './app-tile.js';
import { renderCopyButton } from './copy-button.js';
import { renderDate } from './dates.js';
import { renderPageDocument } from './document.js';
import { renderIcon, renderMicrosoftIcon, type IconName } from './icons.js';
import { renderVerificationBadge } from './verification-badge.js';

// Forty gentle polls cover the five-minute verification code lifetime.
const MAXIMUM_POLL_ATTEMPTS = 40;

// The heading font is drawn on a pixel grid with 9 columns to the em. At the full size, one line
// of a 390px wide phone holds 104 columns. A longer name gets the smaller size, so the button
// of an unverified application stays on the screen.
const FULL_SIZE_COLUMNS = 104;
const USUAL_LETTER_COLUMNS = 7;
// The first match counts. Scripts that the font lacks and that other fonts draw in wide squares
// come last.
const LETTER_COLUMNS: readonly (readonly [letters: RegExp, columns: number])[] = [
  [/[\p{Mn}\p{Me}\p{Cf}]/u, 0],
  [/[ !'’.,:;il]/u, 4],
  [/[()[\]+\-IJfjkrt]/u, 6],
  [/[#&MNVWmwæœДЖЙМФЦШЩЪЫЮжмфцшщъыюΔΛΜΝΦΨΩφψω]/u, 9],
  [/[\u3000-\u303f\uff01-\uff60\p{Extended_Pictographic}]/u, 10],
  [/[\p{scx=Bopo}\p{scx=Hang}\p{scx=Hani}\p{scx=Hira}\p{scx=Kana}]/u, 10],
  [/[\p{scx=Knda}\p{scx=Mlym}\p{scx=Sinh}\p{scx=Taml}\p{scx=Telu}]/u, 10],
];

export type ConsentPermission =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly code: string };

export interface SignInApp {
  readonly activeSince?: Date;
  readonly iconUrl?: string;
  readonly name: string;
  readonly ownerName?: string;
  readonly verified: boolean;
}

export interface SignInPlayer {
  readonly avatarUrl?: string;
  readonly name?: string;
}

export interface SignInSkinChallenge {
  /** False when the player has no own skin, so there is nothing to save first. */
  readonly hasOriginalSkin: boolean;
  readonly model: 'classic' | 'slim';
  readonly username: string;
}

export type SignInMethod =
  /** The address is missing while a verification is being checked. */
  | { readonly address?: SignInAddress; readonly kind: 'online' }
  | { readonly kind: 'microsoft' }
  | {
      readonly challenge?: SignInSkinChallenge;
      readonly error?: string;
      readonly kind: 'skin';
    };

export interface SignInAddress {
  readonly baseDomain: string;
  readonly code: string;
}

export type SignInStep =
  | {
      readonly kind: 'login';
      readonly methods: readonly SignInMethod[];
      readonly notice?: string;
      readonly selectedMethod?: SignInMethod['kind'];
    }
  | {
      readonly codeField?: { readonly length: number; readonly mismatch: boolean };
      readonly kind: 'confirm';
      readonly player: SignInPlayer & { readonly name: string };
    }
  | { readonly kind: 'consent'; readonly player: SignInPlayer };

export interface SignInPageInput {
  readonly app: SignInApp;
  readonly interactionPath: string;
  readonly permissions: readonly ConsentPermission[];
  /** Security-relevant, so it is never optional: every step names where the player lands. */
  readonly redirectHost: string;
  readonly step: SignInStep;
}

export function renderSignInPage(input: SignInPageInput): string {
  const strings = english.interaction;
  const step = input.step;
  const content =
    step.kind === 'login'
      ? `${renderLoginStep(step, input)}${renderAccessDisclosure(input.permissions)}`
      : `${renderIdentity(step, input.interactionPath)}${renderAccess(input)}${
          step.kind === 'confirm' ? renderCodeForm(step, input.interactionPath) : ''
        }`;

  return renderPageDocument({
    content: `      <section class="card consent-card" aria-labelledby="verification-prefix verification-heading">
        <header class="signin-head">
          ${renderPair(input)}
          <p class="signin-prefix" id="verification-prefix">${escapeHtml(strings.heading)}</p>
          ${renderAppName(input.app)}${renderOwner(input.app)}
        </header>${content}${renderFacts(input)}
        <div class="consent-actions">${renderGrantAction(step, input.interactionPath)}
          <form class="signin-cancel" action="${escapeHtml(input.interactionPath)}/abort" method="post">
            <button class="button button-secondary" type="submit">${escapeHtml(strings.cancelButton)}</button>
          </form>
        </div>
      </section>`,
    header: { brand: strings.brand },
    layout: 'narrow',
    mainClass: 'page-column signin',
    ...(step.kind === 'login' ? { script: loginScripts(step.methods) } : {}),
    stylesheet: '/assets/interaction.css',
    title: `${strings.documentTitles[step.kind]} · ${input.app.name}`,
  });
}

function loginScripts(methods: readonly SignInMethod[]): readonly string[] {
  return methods.some((method): boolean => method.kind === 'online' && method.address !== undefined)
    ? ['/assets/interaction.js', '/assets/copy-button.js']
    : ['/assets/interaction.js'];
}

function renderPair(input: SignInPageInput): string {
  const player = input.step.kind === 'login' ? undefined : input.step.player;
  const face =
    player?.avatarUrl === undefined
      ? // The front of a Minecraft head on its own 8x8 pixel grid.
        '<svg class="signin-face signin-face-unknown" aria-hidden="true" fill="currentColor" focusable="false" height="64" viewBox="0 0 8 8" width="64"><path d="M0 0h8v3H7V2H1v1H0zM1 4h2v1H1zM5 4h2v1H5zM3 6h2v1H3z"/></svg>'
      : `<img class="signin-face" src="${escapeHtml(player.avatarUrl)}" alt="" width="64" height="64" decoding="async">`;
  const tile = renderAppTile({
    name: input.app.name,
    ...(input.app.iconUrl === undefined ? {} : { iconUrl: input.app.iconUrl }),
  });
  return `<div class="signin-pair">${tile}<span class="signin-connector"></span>${face}</div>`;
}

function renderAppName(app: SignInApp): string {
  const badge = app.verified
    ? renderVerificationBadge({
        kind: 'app',
        label: english.interaction.verified,
        state: 'verified',
      })
    : '';
  const className = fitsFullSize(app.name) ? '' : ' class="signin-name-long"';
  return `<h1${className} id="verification-heading"><bdi>${escapeHtml(app.name)}</bdi>${badge}</h1>`;
}

function fitsFullSize(name: string): boolean {
  const columns = Array.from(
    name,
    (letter): number =>
      LETTER_COLUMNS.find(([letters]): boolean => letters.test(letter))?.[1] ??
      USUAL_LETTER_COLUMNS,
  );
  return columns.reduce((total, width): number => total + width, 0) <= FULL_SIZE_COLUMNS;
}

function renderOwner(app: SignInApp): string {
  return app.ownerName === undefined
    ? ''
    : `
          <p class="signin-owner">${escapeHtml(english.interaction.ownerBy)} <bdi>${escapeHtml(app.ownerName)}</bdi></p>`;
}

function renderPermission(permission: ConsentPermission): string {
  const text =
    permission.kind === 'code'
      ? `<code>${escapeHtml(permission.code)}</code>`
      : `<span>${escapeHtml(permission.text)}</span>`;
  return `<li>${renderIcon('check', 'list-icon')}${text}</li>`;
}

function renderPermissions(permissions: readonly ConsentPermission[]): string {
  return `<ul class="signin-list signin-receives">
            ${permissions.map(renderPermission).join('\n            ')}
          </ul>`;
}

function renderNeverReceives(): string {
  return `<ul class="signin-list signin-never">
              ${english.interaction.neverReceives
                .map(
                  (item): string =>
                    `<li>${renderIcon('close', 'list-icon')}<span>${escapeHtml(item)}</span></li>`,
                )
                .join('\n              ')}
            </ul>`;
}

/** What the grant gives away. It stays above the button that grants it. */
function renderAccess(input: SignInPageInput): string {
  const strings = english.interaction;
  const heading = fitsFullSize(input.app.name)
    ? escapeHtml(strings.receivesHeading).replace(
        '{app}',
        (): string => `<bdi>${escapeHtml(input.app.name)}</bdi>`,
      )
    : escapeHtml(strings.receivesHeadingUnnamed);
  return `
        <section class="signin-access" aria-labelledby="signin-access-heading">
          <h2 id="signin-access-heading">${heading}</h2>
          ${renderPermissions(input.permissions)}
          <details class="signin-details">
            <summary>${escapeHtml(strings.neverReceivesHeading)}</summary>
            ${renderNeverReceives()}
          </details>
        </section>`;
}

/** Nothing is granted on the login step, so the same lists wait behind one line. */
function renderAccessDisclosure(permissions: readonly ConsentPermission[]): string {
  const strings = english.interaction;
  return `
        <details class="signin-details">
          <summary>${escapeHtml(strings.receivesDisclosure)}</summary>
          ${renderPermissions(permissions)}
          <h2>${escapeHtml(strings.neverReceivesHeading)}</h2>
          ${renderNeverReceives()}
        </details>`;
}

function renderFacts(input: SignInPageInput): string {
  const strings = english.interaction;
  const { activeSince, verified } = input.app;
  const review = verified
    ? `<li>${renderIcon('shield', 'list-icon')}<span>${escapeHtml(strings.verified)}</span></li>`
    : `<li class="signin-fact-warning">${renderIcon('warning', 'list-icon')}<span>${escapeHtml(strings.notVerified)}</span></li>`;
  const active =
    activeSince === undefined
      ? ''
      : `
          <li>${renderIcon('clock', 'list-icon')}<span>${escapeHtml(strings.activeSince).replace(
            '{date}',
            renderDate(activeSince),
          )}</span></li>`;
  return `
        <ul class="signin-list signin-facts">
          <li>${renderIcon('link', 'list-icon')}<span>${escapeHtml(strings.redirectDestinationLabel)} <code><bdi>${escapeHtml(input.redirectHost)}</bdi></code></span></li>
          ${review}${active}
        </ul>`;
}

function renderIdentity(
  step: Extract<SignInStep, { readonly kind: 'confirm' | 'consent' }>,
  interactionPath: string,
): string {
  const strings = english.interaction;
  const isConfirm = step.kind === 'confirm';
  const label = isConfirm
    ? `<h2>${escapeHtml(strings.confirmation.heading)}</h2>`
    : step.player.name === undefined
      ? ''
      : `<p>${escapeHtml(strings.signedInAs)}</p>`;
  const name =
    step.player.name === undefined
      ? ''
      : `
          <p class="signin-player" id="signin-player"><bdi>${escapeHtml(step.player.name)}</bdi></p>`;
  return `
        <div class="signin-identity">
          ${label}${name}
          <form action="${escapeHtml(interactionPath)}/${isConfirm ? 'not-you' : 'switch'}" method="post">
            <button class="signin-switch" type="submit">${escapeHtml(isConfirm ? strings.confirmation.notYou : strings.changeAccount)}</button>
          </form>
        </div>`;
}

const GRANT_FORM_ID = 'signin-grant';

function renderCodeForm(
  step: Extract<SignInStep, { readonly kind: 'confirm' }>,
  interactionPath: string,
): string {
  const field = step.codeField;
  if (field === undefined) {
    return '';
  }
  const strings = english.interaction.confirmation;
  const length = field.length.toString();
  const error = field.mismatch
    ? `
          <p class="field-error" id="confirm-code-error" role="alert">${escapeHtml(strings.codeMismatch)}</p>`
    : '';
  const describedBy = [
    ...(field.mismatch ? ['confirm-code-error'] : []),
    'confirm-code-hint',
    'signin-player',
  ].join(' ');
  return `
        <form class="field" id="${GRANT_FORM_ID}" action="${escapeHtml(interactionPath)}/complete" method="post">
          <label for="confirm-code">${escapeHtml(strings.codeLabel)}</label>${error}
          <input class="signin-code" id="confirm-code" name="code" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" enterkeyhint="go" spellcheck="false" minlength="${length}" maxlength="${length}" pattern="[A-Za-z0-9]{${length}}" aria-describedby="${describedBy}"${field.mismatch ? ' aria-invalid="true"' : ''} required>
          <p class="field-hint" id="confirm-code-hint">${escapeHtml(strings.codeHint)}</p>
        </form>`;
}

/** The granting button comes first in the markup and is drawn on the right. */
function renderGrantAction(step: SignInStep, interactionPath: string): string {
  if (step.kind === 'login') {
    return '';
  }
  const strings = english.interaction;
  if (step.kind === 'confirm' && step.codeField !== undefined) {
    return `
          <button class="button" type="submit" form="${GRANT_FORM_ID}">${escapeHtml(strings.confirmation.continueButton)}</button>`;
  }
  const label =
    step.kind === 'confirm' ? strings.confirmation.continueButton : strings.continueButton;
  return `
          <form action="${escapeHtml(interactionPath)}/complete" method="post">
            <button class="button" type="submit">${escapeHtml(label)}</button>
          </form>`;
}

const METHOD_ICONS = {
  microsoft: 'microsoft',
  online: 'gamepad',
  skin: 'user',
} as const satisfies Record<SignInMethod['kind'], IconName>;

function renderLoginStep(
  step: Extract<SignInStep, { readonly kind: 'login' }>,
  input: SignInPageInput,
): string {
  const strings = english.interaction;
  const notice =
    step.notice === undefined
      ? ''
      : `
        <p class="notice notice-error" role="alert">${escapeHtml(step.notice)}</p>`;
  // The skin status also reports the other methods, so one address is enough for the page.
  const skinPending = step.methods.some(
    (method): boolean => method.kind === 'skin' && method.challenge !== undefined,
  );
  const statusUrl = `${input.interactionPath}${skinPending ? '/skin' : ''}/status`;
  const [firstMethod, ...otherMethods] = step.methods;
  const methods =
    firstMethod === undefined || otherMethods.length > 0
      ? `<fieldset>
            <legend>${escapeHtml(strings.methodHeading)}</legend>
            ${step.methods
              .map((method): string => renderMethodChoice(method, step.selectedMethod, input))
              .join('\n            ')}
          </fieldset>`
      : `<section class="method-single" aria-labelledby="method-${firstMethod.kind}">
            <h2 class="icon-heading" id="method-${firstMethod.kind}">${renderIcon(METHOD_ICONS[firstMethod.kind], 'heading-icon')}${escapeHtml(strings.methods[firstMethod.kind].label)}</h2>
            ${renderMethodPanel(firstMethod, input)}
          </section>`;
  return `${notice}
        <div class="signin-methods" data-status-url="${escapeHtml(statusUrl)}" data-maximum-attempts="${MAXIMUM_POLL_ATTEMPTS.toString()}">
          ${methods}
        </div>`;
}

function renderMethodChoice(
  method: SignInMethod,
  selected: SignInMethod['kind'] | undefined,
  input: SignInPageInput,
): string {
  const strings = english.interaction.methods[method.kind];
  const checked = method.kind === selected ? ' checked' : '';
  return `<div class="method-item">
              <label class="method-option">
                <input class="visually-hidden" type="radio" name="verification-method" value="${method.kind}" data-method-choice${checked}>
                ${renderIcon(METHOD_ICONS[method.kind], 'list-icon')}<span class="method-option-text"><strong id="method-${method.kind}">${escapeHtml(strings.label)}</strong><small>${escapeHtml(strings.detail)}</small></span>
              </label>
              ${renderMethodPanel(method, input)}
            </div>`;
}

function renderMethodPanel(method: SignInMethod, input: SignInPageInput): string {
  const content =
    method.kind === 'online'
      ? renderOnlineMethod(method, input.interactionPath)
      : method.kind === 'microsoft'
        ? renderMicrosoftMethod(input.interactionPath)
        : renderSkinMethod(method, input.interactionPath);
  return `<div class="method-panel" data-method-panel="${method.kind}" role="group" aria-labelledby="method-${method.kind}">${content}
              </div>`;
}

function renderOnlineMethod(
  method: Extract<SignInMethod, { readonly kind: 'online' }>,
  interactionPath: string,
): string {
  const strings = english.interaction;
  const address = method.address;
  const instructions =
    address === undefined
      ? ''
      : `
                <div class="method-instructions" data-hide-on="expired">
                  <div class="signin-address-row">
                    <code class="signin-address" data-address>${escapeHtml(address.code)}<wbr>.${escapeHtml(address.baseDomain)}</code>
                    ${renderCopyButton({ label: strings.online.copyAddress, target: '[data-address]' })}
                  </div>
                  <ol class="steps">
                    ${strings.online.steps.map((text): string => `<li>${escapeHtml(text)}</li>`).join('\n                    ')}
                  </ol>
                  <p class="field-hint">${escapeHtml(strings.online.addressLifetime)}</p>
                </div>`;
  return `${instructions}${renderStatus({
    expired: strings.status.expired,
    pending: address === undefined ? strings.status.processing : strings.status.pending,
    restartLabel: strings.status.newAddress,
    restartUrl: `${interactionPath}?method=online`,
  })}`;
}

function renderMicrosoftMethod(interactionPath: string): string {
  const strings = english.interaction.microsoft;
  return `
                <p class="field-hint">${escapeHtml(strings.hint)}</p>
                <a class="button" href="${escapeHtml(interactionPath)}/microsoft/start">${renderMicrosoftIcon('button-icon')}${escapeHtml(strings.startButton)}</a>`;
}

function renderSkinMethod(
  method: Extract<SignInMethod, { readonly kind: 'skin' }>,
  interactionPath: string,
): string {
  const error =
    method.error === undefined
      ? ''
      : `
                <p class="field-error" id="skin-error" role="alert">${escapeHtml(method.error)}</p>`;
  return `${error}${
    method.challenge === undefined
      ? renderSkinUsernameForm(method.error !== undefined, interactionPath)
      : renderSkinChallenge(method.challenge, interactionPath)
  }`;
}

function renderSkinUsernameForm(hasError: boolean, interactionPath: string): string {
  const strings = english.interaction.skin;
  const invalid = hasError ? ' aria-invalid="true"' : '';
  const describedBy = hasError ? 'skin-error skin-hint' : 'skin-hint';
  return `
                <p class="field-hint" id="skin-hint">${escapeHtml(strings.startHint)}</p>
                <form class="field" action="${escapeHtml(interactionPath)}/skin/start" method="post" data-skin-lookup data-lookup-url="${escapeHtml(interactionPath)}/skin/lookup" data-avatar-url-template="/api/avatars/{uuid}/face?size=64&amp;layers=all" data-lookup-found-message="${escapeHtml(strings.lookupFound)}" data-lookup-not-found-message="${escapeHtml(strings.lookupNotFound)}" data-lookup-unavailable-message="${escapeHtml(strings.lookupUnavailable)}">
                  <label for="skin-username">${escapeHtml(strings.accountLabel)}</label>
                  <input id="skin-username" name="username" type="text" minlength="3" maxlength="16" pattern="[A-Za-z0-9_]+" autocapitalize="none" autocomplete="username" spellcheck="false" aria-describedby="${describedBy}"${invalid} required data-skin-username>
                  <div class="skin-lookup-result" data-skin-lookup-result hidden>
                    <img class="skin-lookup-avatar" data-skin-avatar alt="" width="32" height="32" decoding="async" hidden>
                    <p class="field-hint" data-skin-lookup-status role="status" aria-live="polite"></p>
                  </div>
                  <button class="button" type="submit">${escapeHtml(strings.startButton)}</button>
                </form>`;
}

function renderSkinChallenge(challenge: SignInSkinChallenge, interactionPath: string): string {
  const strings = english.interaction.skin;
  const model = challenge.model === 'slim' ? strings.modelSlim : strings.modelClassic;
  const backup = challenge.hasOriginalSkin
    ? `
                  <li>${escapeHtml(strings.backupStep)}
                    <a class="button button-secondary" href="${escapeHtml(interactionPath)}/skin/original-download" download>${escapeHtml(strings.backupButton)}</a></li>`
    : '';
  return `
                <p class="field-hint">${escapeHtml(strings.challengeFor).replace(
                  '{username}',
                  (): string => `<strong><bdi>${escapeHtml(challenge.username)}</bdi></strong>`,
                )}</p>
                <ol class="steps skin-steps">${backup}
                  <li>${escapeHtml(strings.downloadStep)}
                    <a class="button" href="${escapeHtml(interactionPath)}/skin/download" download>${escapeHtml(strings.downloadButton)}</a></li>
                  <li>${escapeHtml(strings.uploadStep).replace('{model}', `<strong>${escapeHtml(model)}</strong>`)}
                    <a class="button button-secondary" href="${escapeHtml(strings.changeSkinUrl)}" target="_blank" rel="noopener noreferrer">${renderIcon('externalLink', 'button-icon')}${escapeHtml(strings.uploadButton)}</a></li>
                  <li>${escapeHtml(strings.waitStep)}${renderStatus({
                    ...strings.status,
                    restartLabel: strings.restartButton,
                    restartUrl: `${interactionPath}?method=skin`,
                  })}</li>
                </ol>
                <form action="${escapeHtml(interactionPath)}/skin/discard" method="post">
                  <button class="signin-switch" type="submit">${escapeHtml(strings.differentUsername)}</button>
                </form>`;
}

/** The live line of a method, with the way on when its code or its checks run out. */
function renderStatus(input: {
  readonly expired: string;
  readonly pending: string;
  readonly restartLabel: string;
  readonly restartUrl: string;
}): string {
  const strings = english.interaction.status;
  const url = escapeHtml(input.restartUrl);
  return `
                <div class="method-status" data-status-region data-pending-message="${escapeHtml(input.pending)}" data-network-message="${escapeHtml(strings.network)}" data-verified-message="${escapeHtml(strings.verified)}" data-expired-message="${escapeHtml(input.expired)}" data-stopped-message="${escapeHtml(strings.stopped)}">
                  <p class="signin-status" data-status-message data-state="pending" role="status" aria-live="polite">${escapeHtml(input.pending)}</p>
                  <a class="button" href="${url}" data-show-on="expired" hidden>${renderIcon('refresh', 'button-icon')}${escapeHtml(input.restartLabel)}</a>
                  <a class="button" href="${url}" data-show-on="stopped" hidden>${renderIcon('refresh', 'button-icon')}${escapeHtml(strings.checkAgain)}</a>
                  <noscript><div class="stack">
                    <p class="field-hint">${escapeHtml(english.interaction.noJavaScript)}</p>
                    <a class="button button-secondary" href="${url}">${escapeHtml(strings.checkAgain)}</a>
                  </div></noscript>
                </div>`;
}
