import { english } from '../locales/en.js';
import { escapeHtml } from './html.js';
import { highlightCode } from './ui/code-highlight.js';
import { renderCopyButton } from './ui/copy-button.js';
import { renderPageDocument, type PageShare } from './ui/document.js';
import { renderIcon, type IconName } from './ui/icons.js';
import { DEMO_PLAYER, formatShowcaseCaption, type DemoPlayer } from './demo-players.js';
import { siteHeader } from './ui/site-chrome.js';

const SOURCE_URL = 'https://github.com/danielsebesta/craftlogin';

// Display-only sample from the verification-code alphabet; not a live session.
const DEMO_SERVER_ADDRESS = 'K7XQ2M9P.craftlogin.com';
const DEMO_SIGN_IN_HOST = 'craftlogin.com';
const CODE_SLOT = '{code}';

export interface LandingPageInput {
  readonly demoPlayer?: DemoPlayer;
  readonly share?: PageShare;
  readonly showDocumentation: boolean;
}

function avatarUrl(uuid: string, view: string): string {
  return `/api/avatars/${encodeURIComponent(uuid)}/${view}`;
}

function playerFace(player: DemoPlayer): string {
  return `<img class="player-face" src="${escapeHtml(avatarUrl(player.uuid, 'face'))}" alt="" width="48" height="48" loading="lazy" decoding="async">`;
}

function demoWindow(frame: string): string {
  return `<div class="demo-window" aria-hidden="true">${frame}</div>`;
}

function demoBrowser(body: string): string {
  return demoWindow(`<div class="demo-browser">
                <div class="demo-bar"><span class="demo-address">${renderIcon('lock')}${escapeHtml(english.landing.demo.siteAddress)}</span></div>
                ${body}
              </div>`);
}

// The first two lines come from the message the server really sends, so the demo cannot
// drift from the game. Solid squares stand in for the code: only the player can read it.
function renderKickMessage(): string {
  const [enterCode = '', signingIn = ''] = english.minecraft
    .successWithCode(english.landing.demo.appName, CODE_SLOT, DEMO_SIGN_IN_HOST)
    .split('\n');
  return `<p>${escapeHtml(enterCode).replace(CODE_SLOT, '<span class="kick-code"></span>')}</p>
                  <p>${escapeHtml(signingIn)}</p>`;
}

function renderFlow(demoPlayer: DemoPlayer): string {
  const { demo, flow } = english.landing;
  const steps = [
    {
      copy: flow.button,
      window: demoBrowser(
        `<div class="demo-body">
                  <p class="demo-title">${escapeHtml(demo.siteHeading)}</p>
                  <p class="demo-muted">${escapeHtml(demo.siteText)}</p>
                  <span class="button"><img src="/favicon-96x96.png" alt="" width="24" height="24" decoding="async">${escapeHtml(demo.signInButton)}</span>
                </div>`,
      ),
    },
    {
      copy: flow.join,
      window: demoWindow(
        `<div class="demo-game">
                <div class="demo-join">
                  <span class="demo-game-title">${escapeHtml(demo.gameTitle)}</span>
                  <span class="demo-muted">${escapeHtml(demo.addressLabel)}</span>
                  <span class="demo-field"><span class="demo-typed">${escapeHtml(DEMO_SERVER_ADDRESS)}</span></span>
                  <span class="demo-game-button">${escapeHtml(demo.joinButton)}</span>
                </div>
                <div class="demo-body demo-kick">
                  <p class="demo-muted">${escapeHtml(demo.kickTitle)}</p>
                  ${renderKickMessage()}
                </div>
              </div>`,
      ),
    },
    {
      copy: flow.result,
      window: demoBrowser(
        `<div class="demo-body demo-result">
                  <img class="demo-player" src="${escapeHtml(avatarUrl(demoPlayer.uuid, 'bust'))}" alt="" width="96" height="96" decoding="async">
                  <p class="demo-title">${escapeHtml(demoPlayer.name)}</p>
                  <p class="player-verified">${renderIcon('check')}${escapeHtml(demo.signedIn)}</p>
                </div>`,
      ),
    },
  ];

  return `<section class="container landing-section" aria-labelledby="flow-heading">
      <div class="section-head">
        <h2 id="flow-heading">${escapeHtml(flow.heading)}</h2>
      </div>
      <ol class="handoff">
          ${steps
            .map(
              (step, index): string => `<li class="handoff-step">
              <div class="handoff-visual">${index === 0 ? '' : renderIcon('arrowRight', 'ui-icon handoff-arrow')}${step.window}</div>
              <div class="handoff-copy">
                <h3>${escapeHtml(step.copy.title)}</h3>
                <p>${escapeHtml(step.copy.detail)}</p>
              </div>
            </li>`,
            )
            .join('\n          ')}
        </ol>
    </section>`;
}

function renderProof(demoPlayer: DemoPlayer): string {
  const strings = english.landing.proof;
  const side = (heading: string, face: string, status: string): string => `<div class="proof-side">
          <h3>${escapeHtml(heading)}</h3>
          <div class="proof-comment">
            ${face}
            <div>
              <p class="proof-author"><strong>${escapeHtml(demoPlayer.name)}</strong>${status}</p>
              <p>${escapeHtml(strings.message)}</p>
            </div>
          </div>
        </div>`;

  return `<section class="container landing-section" aria-labelledby="proof-heading">
      <div class="landing-split">
      <div class="section-head">
        <h2 id="proof-heading">${escapeHtml(strings.heading)}</h2>
      </div>
      <div class="card proof">
        ${side(
          strings.nickname.heading,
          `<span class="proof-unknown">${renderIcon('user')}</span>`,
          `<span class="proof-unverified">${escapeHtml(strings.nickname.status)}</span>`,
        )}
        ${side(
          strings.verified.heading,
          playerFace(demoPlayer),
          `<span class="player-verified">${renderIcon('check')}${escapeHtml(strings.verified.status)}</span>`,
        )}
      </div>
      </div>
      <ul class="column-list">
        ${strings.useCases
          .map(
            (useCase): string => `<li>
          <h3>${escapeHtml(useCase.title)}</h3>
          <p>${escapeHtml(useCase.detail)}</p>
        </li>`,
          )
          .join('\n        ')}
      </ul>
    </section>`;
}

function renderClaims(demoPlayer: DemoPlayer): string {
  const strings = english.landing.claims;
  // The address in the "picture" claim answers with exactly this image.
  const picture = `<dd class="payload-picture"><img src="/avatar/${encodeURIComponent(demoPlayer.uuid)}" alt="" width="64" height="64" loading="lazy" decoding="async"></dd>`;
  const rows = [
    { code: highlightCode(`"sub": "${demoPlayer.uuid}",`), detail: strings.sub, media: '' },
    {
      code: highlightCode(`"preferred_username": "${demoPlayer.name}",`),
      detail: strings.preferredUsername,
      media: '',
    },
    {
      // Where the address has to wrap, it does so at a slash and not inside a word.
      code: highlightCode(`"picture": "https://craftlogin.com/avatar/${demoPlayer.uuid}"`).replace(
        '/avatar/',
        '/<wbr>avatar/<wbr>',
      ),
      detail: strings.picture,
      media: picture,
    },
  ];

  return `<section class="container landing-section landing-split" aria-labelledby="claims-heading">
      <div class="section-head">
        <h2 id="claims-heading">${escapeHtml(strings.heading)}</h2>
        <p>${escapeHtml(strings.text)}</p>
      </div>
      <div class="card payload">
        <span class="payload-brace" aria-hidden="true">{</span>
        <dl>
          ${rows
            .map(
              (row): string => `<div class="payload-row">
            <dt><code>${row.code}</code></dt>
            <dd>${escapeHtml(row.detail)}</dd>${row.media}
          </div>`,
            )
            .join('\n          ')}
        </dl>
        <span class="payload-brace" aria-hidden="true">}</span>
      </div>
    </section>`;
}

function renderAvatars(demoPlayer: DemoPlayer): string {
  const strings = english.landing.avatars;
  const views = [
    { label: strings.face, name: 'face' },
    { label: strings.bust, name: 'bust' },
    { label: strings.body, name: 'body' },
    { label: strings.side, name: 'side' },
    { label: strings.back, name: 'back' },
    { label: strings.wings, name: 'wings' },
  ] as const;

  return `<section class="container landing-section" aria-labelledby="avatars-heading">
      <div class="card card-flush bench">
        <div class="bench-intro">
          <div class="section-head">
            <h2 id="avatars-heading">${escapeHtml(strings.heading)}</h2>
            <p>${escapeHtml(strings.text)}</p>
          </div>
          <form class="bench-form" data-avatar-lookup>
            <label class="field-label" for="avatar-lookup-input">${escapeHtml(strings.lookupLabel)}</label>
            <div class="bench-url">
              <div class="bench-field">
                <span class="bench-path" aria-hidden="true">/api/avatars/</span><input id="avatar-lookup-input" name="player" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="64" placeholder="${escapeHtml(demoPlayer.name)}">
              </div>
              <button class="button button-secondary" type="submit">${escapeHtml(strings.lookupAction)}</button>
            </div>
            <p class="bench-caption" aria-live="polite" data-avatar-caption data-caption-template="${escapeHtml(strings.showcaseCaption)}" data-empty-message="${escapeHtml(strings.lookupEmpty)}">${escapeHtml(formatShowcaseCaption(strings.showcaseCaption, demoPlayer))}</p>
          </form>
        </div>
        <ul class="bench-stage">
          ${views
            .map(
              (view): string => `<li class="bench-view">
            <img src="${escapeHtml(avatarUrl(demoPlayer.uuid, view.name))}" alt="${escapeHtml(strings.exampleAlt)}: ${escapeHtml(view.label)}" width="128" height="128" loading="lazy" decoding="async" data-avatar-view="${view.name}">
            <code>${view.name}</code>
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </div>
    </section>`;
}

function renderSecurity(): string {
  const strings = english.landing.security;
  const column = (items: readonly string[], icon: IconName, heading: string): string => `<div>
        <h3>${escapeHtml(heading)}</h3>
        <ul class="ledger-list">
          ${items
            .map(
              (item): string =>
                `<li>${renderIcon(icon, 'ui-icon ledger-icon')}${escapeHtml(item)}</li>`,
            )
            .join('\n          ')}
        </ul>
      </div>`;

  return `<section class="container landing-section landing-split" aria-labelledby="security-heading">
      <div class="section-head">
        <h2 id="security-heading">${escapeHtml(strings.heading)}</h2>
        <p>${escapeHtml(strings.text)}</p>
        <a href="/privacy">${escapeHtml(strings.privacyAction)}</a>
      </div>
      <div class="ledger">
        ${column(strings.stored.items, 'check', strings.stored.heading)}
        ${column(strings.neverStored.items, 'close', strings.neverStored.heading)}
      </div>
    </section>`;
}

function renderGetStarted(): string {
  const strings = english.landing.getStarted;
  const promptStrings = english.landing.aiPrompt;

  return `<section class="container landing-section" aria-labelledby="get-started-heading">
      <div class="card start-band">
        <div class="section-head">
          <h2 id="get-started-heading">${escapeHtml(strings.heading)}</h2>
          <p>${escapeHtml(strings.intro)}</p>
        </div>
        <ol class="start-steps">
          ${strings.steps
            .map(
              (step): string => `<li>
            <h3>${escapeHtml(step.title)}</h3>
            <p>${escapeHtml(step.detail)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ol>
        <div class="button-row landing-actions">
          <a class="button" href="/developers">${renderIcon('briefcase', 'button-icon')}${escapeHtml(strings.consoleAction)}</a>
          <a class="button button-secondary" href="/docs/">${renderIcon('bookOpen', 'button-icon')}${escapeHtml(strings.docsAction)}</a>
        </div>
        <div class="agent" id="implement-with-ai">
          <div class="agent-head">
            <div>
              <h3 id="implement-with-ai-heading">${escapeHtml(promptStrings.heading)}</h3>
              <p>${escapeHtml(promptStrings.text)}</p>
            </div>
            ${renderCopyButton({ label: promptStrings.copy, target: '#craftlogin-agent-prompt' })}
          </div>
          <details>
            <summary>${escapeHtml(promptStrings.show)}</summary>
            <pre id="craftlogin-agent-prompt" class="code-block" aria-labelledby="implement-with-ai-heading"><code>${highlightCode(promptStrings.prompt)}</code></pre>
          </details>
        </div>
      </div>
    </section>`;
}

export function renderLandingPage(input: LandingPageInput): string {
  const strings = english.landing;
  const demoPlayer = input.demoPlayer ?? DEMO_PLAYER;

  const secondaryAction = input.showDocumentation
    ? `<a class="button button-secondary" href="/docs/">${renderIcon('bookOpen', 'button-icon')}${escapeHtml(strings.hero.documentationAction)}</a>`
    : `<a class="button button-secondary" href="${SOURCE_URL}">${renderIcon('externalLink', 'button-icon')}${escapeHtml(strings.hero.githubAction)}</a>`;

  return renderPageDocument({
    content: `      <section class="landing-hero" aria-labelledby="hero-heading">
        <div class="container landing-hero-copy">
          <h1 id="hero-heading">${escapeHtml(strings.hero.heading)}</h1>
          <p class="landing-lead">${escapeHtml(strings.hero.lead)}</p>
          <div class="button-row landing-actions">
            <a class="button" href="/developers">${renderIcon('briefcase', 'button-icon')}${escapeHtml(strings.hero.consoleAction)}</a>
            ${secondaryAction}
          </div>
          <p class="landing-requirement">${escapeHtml(strings.hero.requirement)}</p>
        </div>
        <div class="landing-scene" aria-hidden="true"></div>
      </section>
${renderFlow(demoPlayer)}
${renderProof(demoPlayer)}
${renderClaims(demoPlayer)}
${renderAvatars(demoPlayer)}
${renderSecurity()}
${renderGetStarted()}`,
    description: strings.hero.lead,
    header: siteHeader('/'),
    mainClass: 'landing',
    script: ['/assets/copy-button.js', '/assets/avatar-lookup.js'],
    ...(input.share === undefined ? {} : { share: input.share }),
    stylesheet: '/assets/landing.css',
    title: `${strings.navigation.brand} · ${strings.hero.heading}`,
  });
}
