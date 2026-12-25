import { describe, expect, it } from 'vitest';

import { interactionScript } from '../../src/api/interaction-assets.js';
import {
  renderInteractionPage,
  type InteractionPageInput,
  type SkinProblem,
} from '../../src/api/interaction-page.js';
import { renderMicrosoftOAuthResultPage } from '../../src/api/microsoft-oauth-result-page.js';
import { renderOAuthErrorPage } from '../../src/api/ui/oauth-error-page.js';
import { signInSurfaceStyles } from '../../src/api/ui/surface.js';
import { english } from '../../src/locales/en.js';

const strings = english.interaction;
const verifiedPlayer = {
  uuid: '853c80ef-3c37-49fd-aa49-938b674adae6',
  username: 'VerifiedPlayer',
};
const baseInput: InteractionPageInput = {
  appName: 'Maps & More',
  interactionId: 'interaction-id',
  kind: 'login',
  minecraftBaseDomain: 'craftlogin.localhost',
  redirectHost: 'client.example',
  scope: 'openid profile offline_access',
};
const allMethods: InteractionPageInput = {
  ...baseInput,
  allowsMicrosoftVerification: true,
  allowsSkinVerification: true,
  code: 'ABCDEFGH',
};
const steps: readonly (readonly [name: string, input: InteractionPageInput])[] = [
  ['login', allMethods],
  ['confirm', { ...baseInput, requiresConfirmCode: true, verifiedPlayer }],
  ['confirm without a code', { ...baseInput, verifiedPlayer }],
  ['consent', { ...baseInput, accountName: 'VerifiedPlayer', kind: 'consent' }],
];

function positionOf(page: string, text: string): number {
  const position = page.indexOf(text);
  expect(position, text).toBeGreaterThanOrEqual(0);
  return position;
}

describe('facts about the application', (): void => {
  it.each(steps)('names the return host and who verified it on the %s step', (_name, input) => {
    const verified = renderInteractionPage({
      ...input,
      appVerified: true,
      redirectHost: 'client.example:8443',
    });
    const unverified = renderInteractionPage(input);

    expect(verified).toContain(strings.redirectDestinationLabel);
    expect(verified).toContain('<code><bdi>client.example:8443</bdi></code>');
    expect(verified).toContain(`<span>${strings.verified}</span>`);
    expect(verified).not.toContain(strings.notVerified);
    expect(unverified).toContain('<code><bdi>client.example</bdi></code>');
    expect(unverified).toContain(`<span>${strings.notVerified}</span>`);
    expect(unverified).not.toContain(`<span>${strings.verified}</span>`);
    // They are plain rows above the buttons, never folded into a disclosure.
    const facts = /<ul class="signin-list signin-facts">[\s\S]*?<\/ul>/u.exec(unverified)?.[0];
    expect(facts).toContain('<bdi>client.example</bdi>');
    expect(facts).toContain(strings.notVerified);
    expect(unverified.replaceAll(/<details[\s\S]*?<\/details>/gu, '')).toContain(facts);
    expect(positionOf(unverified, 'signin-facts')).toBeLessThan(
      positionOf(unverified, '<div class="consent-actions">'),
    );
  });

  it('uses one word for one fact', (): void => {
    // The badge beside the name and the row below state the same thing.
    expect(strings.verified).toBe('Verified by CraftLogin');
    expect(strings.notVerified).toBe(
      'Not verified by CraftLogin. Continue only if you trust this app.',
    );
    for (const [, input] of steps) {
      expect(renderInteractionPage({ ...input, appVerified: true })).not.toMatch(/reviewed/iu);
      expect(renderInteractionPage(input)).not.toMatch(/reviewed/iu);
    }
  });

  it('escapes the return host', (): void => {
    expect(renderInteractionPage({ ...baseInput, redirectHost: '<img src=x>' })).not.toContain(
      '<img src=x>',
    );
  });

  it('says how long the application has existed when that is known', (): void => {
    const page = renderInteractionPage({
      ...baseInput,
      appActiveSince: new Date('2026-01-02T23:30:00.000Z'),
    });

    expect(page).toContain(
      'Active since <time datetime="2026-01-02T23:30:00.000Z">2 Jan 2026</time>',
    );
    expect(renderInteractionPage(baseInput)).not.toContain('Active since');
  });
});

describe('what the application receives', (): void => {
  it.each(steps.filter(([name]) => name !== 'login'))(
    'stands above the granting button on the %s step',
    (_name, input) => {
      const page = renderInteractionPage(input);
      const list = positionOf(page, 'class="signin-list signin-receives"');

      expect(list).toBeGreaterThan(positionOf(page, 'Maps &amp; More</bdi> will receive'));
      const button = positionOf(page, input.kind === 'consent' ? '>Allow</button>' : '>Continue<');
      expect(list).toBeLessThan(button);
      expect(list).toBeLessThan(positionOf(page, 'action="/interaction/interaction-id/complete"'));
      // Visible, not behind the line that says what the application never receives.
      expect(page.replaceAll(/<details[\s\S]*?<\/details>/gu, '')).toContain('signin-receives');
      // The granting button comes before Cancel, so it is first for the keyboard and on phones.
      expect(button).toBeLessThan(positionOf(page, 'action="/interaction/interaction-id/abort"'));
    },
  );

  it('grants nothing on the login step', (): void => {
    const page = renderInteractionPage(allMethods);

    expect(page).toContain(strings.receivesDisclosure);
    expect(page).toContain(strings.scopeOffline);
    expect(page).not.toContain('/complete');
  });

  // Measured in Chromium and Firefox at 390x844 and 1440x900, in 19 scripts and with return hosts
  // of up to 30 characters: an unverified application keeps Continue on the screen, also after a
  // wrong code, only with the smaller heading and without its name in the second one.
  it('gives a name that needs a second line on a phone the smaller heading', (): void => {
    for (const [appName, long] of [
      ['Kingdom Network', false],
      ['Community Market', true],
      ['Example Community Forum', true],
      ['Community Management Dashboard', true],
      // Wide letters fill the line sooner, and narrow ones later.
      ['A'.repeat(14), false],
      ['A'.repeat(15), true],
      ['Fjord Trails Wiki', false],
      ['\u6211\u7684\u4e16\u754c\u4e2d\u6587\u751f\u5b58\u670d\u52a1', false],
      ['\u6211\u7684\u4e16\u754c\u4e2d\u6587\u751f\u5b58\u670d\u52a1\u5668\u8bba\u575b', true],
      ['\u30de\u30a4\u30f3\u30af\u30e9\u30d5\u30c8\u30b5\u30fc\u30d0\u30fc\u3067\u3059', true],
      ['\ub9c8\uc778\ud06c\ub798\ud504\ud2b8 \uc11c\ubc84 \ud3ec\ub7fc\uc9c0\ub3c4', true],
      ['MMMM WWWW MMMM', true],
      // Accents take no place of their own.
      ['Ti\u1ebfng Vi\u1ec7t Craft'.normalize('NFD'), false],
      ['A'.repeat(100), true],
    ] as const) {
      const page = renderInteractionPage({
        ...baseInput,
        appName,
        confirmProblem: 'incorrect',
        redirectHost: 'forum.wonderland-maps.org',
        requiresConfirmCode: true,
        verifiedPlayer,
      });
      const className = long ? ' class="signin-name-long"' : '';

      expect(page).toContain(`<h1${className} id="verification-heading"><bdi>${appName}</bdi>`);
      expect(page.includes(strings.receivesHeadingUnnamed), appName).toBe(long);
    }
    expect(signInSurfaceStyles).toMatch(/\.signin-name-long \{\s*font-size: var\(--t-lg\);/u);
    expect(signInSurfaceStyles).toMatch(
      /@media \(max-height: 60rem\) \{\s*\.consent-card \{\s*gap: var\(--s4\);/u,
    );
    // The host needs a second line of its own on a phone.
    expect(signInSurfaceStyles).toMatch(
      /@media \(max-width: 40rem\) \{[\s\S]*\.consent-card:has\(\.signin-head\) \{\s*gap: var\(--s3\);/u,
    );
  });

  it('says only UUID when that is all the application asked for', (): void => {
    const uuidOnly = renderInteractionPage({ ...baseInput, kind: 'consent', scope: 'openid' });

    expect(uuidOnly).toContain(`<span>${strings.scopeUuid}</span>`);
    expect(uuidOnly).not.toContain(strings.scopeIdentity);
    // The account page lists the same connection in the same words.
    expect(strings.scopeUuid).toBe(english.account.permissions.openid);
  });

  it('keeps replacement patterns in a name as plain text', (): void => {
    const page = renderInteractionPage({ ...baseInput, appName: "Maps $& $'", kind: 'consent' });

    expect(page).toContain('<bdi>Maps $&amp; $&#039;</bdi> will receive');
  });
});

describe('application identity', (): void => {
  it('keeps stacked marks of a name inside its own heading', (): void => {
    const rule = /\.signin-head h1,\s*\.signin-access h2 \{([^}]*)\}/u.exec(
      signInSurfaceStyles,
    )?.[1];

    expect(rule).toContain('overflow: hidden;');
    // Measured: the lowest marks of a Burmese syllable end 7px below the line.
    expect(rule).toContain('padding-block: var(--s1) var(--s2);');
    expect(rule).toContain('margin-block: calc(-1 * var(--s1)) calc(-1 * var(--s2));');
  });

  it('labels a verified application beside its name', (): void => {
    const page = renderInteractionPage({ ...baseInput, appVerified: true });

    expect(page).toContain(
      `<h1 id="verification-heading"><bdi>Maps &amp; More</bdi><span class="verification-badge verification-badge-verified"`,
    );
    expect(page).toContain(`title="${strings.verified}"`);
    // The icon is inlined so it inherits text color; an <img> would not and
    // would add a second request.
    expect(page).toContain('<span class="verification-badge-dot"><svg');
  });

  it('shows no badge for an unverified application', (): void => {
    const page = renderInteractionPage(baseInput);

    expect(page).toContain('<h1 id="verification-heading"><bdi>Maps &amp; More</bdi></h1>');
    expect(page).not.toContain('verification-badge');
    expect(page).not.toContain(`>${strings.verified}<`);
  });

  it('escapes an application name and an owner that contain markup', (): void => {
    const page = renderInteractionPage({
      ...baseInput,
      appName: '<script>alert(1)</script>',
      appVerified: true,
      owner: { name: '<b>owner</b>' },
    });

    expect(page).not.toContain('<script>alert(1)</script>');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).toContain('by <bdi>&lt;b&gt;owner&lt;/b&gt;</bdi>');
  });

  it('draws the application beside the player, with a monogram and an empty head as fallback', (): void => {
    const known = renderInteractionPage({
      ...baseInput,
      accountAvatarUrl: '/api/avatars/uuid/face?size=64&layers=all',
      appIconUrl: '/api/apps/cl_icon/icon?v=abc123',
      kind: 'consent',
    });
    const unknown = renderInteractionPage(baseInput);

    expect(known).toContain(
      '<img class="app-tile" src="/api/apps/cl_icon/icon?v=abc123" alt="" width="64" height="64" decoding="async"><span class="signin-connector"></span><img class="signin-face" src="/api/avatars/uuid/face?size=64&amp;layers=all"',
    );
    expect(unknown).toContain('aria-hidden="true">M</span><span class="signin-connector">');
    expect(unknown).toContain('<svg class="signin-face signin-face-unknown" aria-hidden="true"');
  });

  it('escapes an icon URL that contains markup', (): void => {
    const page = renderInteractionPage({
      ...baseInput,
      appIconUrl: '/icon"><script>alert(1)</script>',
    });

    expect(page).not.toContain('<script>alert(1)</script>');
    expect(page).toContain('&quot;&gt;&lt;script&gt;');
  });

  it('names the step first in the page title', (): void => {
    const titles = steps.map(([, input]) =>
      /<title>([^<]*)<\/title>/u.exec(renderInteractionPage(input))?.at(1),
    );

    expect(titles).toEqual([
      'Verify your account · Maps &amp; More',
      'Is this you? · Maps &amp; More',
      'Is this you? · Maps &amp; More',
      'Allow access · Maps &amp; More',
    ]);
  });
});

describe('login step', (): void => {
  it('opens every method under its own row, with the address before the steps', (): void => {
    const page = renderInteractionPage(allMethods);
    const online = positionOf(page, 'data-method-panel="online"');
    const microsoft = positionOf(page, 'value="microsoft"');

    expect(page.match(/data-method-choice/gu)).toHaveLength(3);
    expect(page).not.toContain('data-method-choice checked');
    expect(positionOf(page, 'value="online"')).toBeLessThan(online);
    expect(online).toBeLessThan(microsoft);
    expect(positionOf(page, 'ABCDEFGH<wbr>.craftlogin.localhost')).toBeGreaterThan(online);
    expect(positionOf(page, 'data-copy-target="[data-address]"')).toBeLessThan(
      positionOf(page, strings.online.steps[0] ?? ''),
    );
    expect(positionOf(page, 'data-status-message')).toBeLessThan(microsoft);
    // The rows open without JavaScript.
    expect(signInSurfaceStyles).toContain('.method-item:not(:has(input:checked)) .method-panel');
  });

  it('shows the panel of a single method directly', (): void => {
    const page = renderInteractionPage({ ...baseInput, code: 'ABCDEFGH' });

    expect(page).not.toContain('data-method-choice');
    expect(page).not.toContain('<fieldset');
    expect(page).toContain(strings.methods.online.label);
    expect(page).toContain('data-address');
  });

  it('shows no address while a verification is being checked', (): void => {
    const page = renderInteractionPage(baseInput);

    expect(page).not.toContain('data-address');
    expect(page).toContain(`role="status" aria-live="polite">${strings.status.processing}</p>`);
  });

  it('states the time limit once', (): void => {
    expect(renderInteractionPage(allMethods).match(/minutes/gu)).toHaveLength(1);
  });

  it('announces no plus or minus with the methods and disclosures', (): void => {
    const signs = [
      ...signInSurfaceStyles.matchAll(/content: "(?:\+|\\2212)"([^;]*);\s*([^;}]*)/gu),
    ];

    // The plain value stays first for browsers that do not know the alternative text.
    expect(signs.filter(([, alternative]) => alternative === '')).toHaveLength(4);
    for (const [rule, alternative, next] of signs) {
      if (alternative === '') expect(next, rule).toMatch(/^content: "(?:\+|\\2212)" \/ ""$/u);
    }
  });

  it('offers a new address and a manual check as plain links to the same page', (): void => {
    const page = renderInteractionPage({ ...baseInput, code: 'ABCDEFGH' });

    expect(page).toContain(
      '<a class="button" href="/interaction/interaction-id?method=online" data-show-on="expired" hidden>',
    );
    // "Code" on this page means the one from the game.
    expect(page).toContain('Get a new address</a>');
    const fallback = /<noscript>[\s\S]*?<\/noscript>/u.exec(page)?.[0];
    expect(fallback).toContain(strings.noJavaScript);
    expect(fallback).toContain('href="/interaction/interaction-id?method=online"');
  });

  it('keeps the chosen method open and explains why the player is back', (): void => {
    const page = renderInteractionPage({
      ...allMethods,
      confirmProblem: 'exhausted',
      selectedMethod: 'online',
    });

    expect(page).toContain('value="online" data-method-choice checked');
    expect(page).toContain(`role="alert">${strings.confirmation.attemptsExhausted}</p>`);
    expect(renderInteractionPage({ ...allMethods, confirmProblem: 'expired' })).toContain(
      strings.confirmation.expired,
    );
    // A wrong code is only a fact about the confirmation step.
    expect(renderInteractionPage({ ...allMethods, confirmProblem: 'incorrect' })).not.toContain(
      strings.confirmation.codeMismatch,
    );
  });

  it('puts the reason of a failed skin start into the skin panel', (): void => {
    const messages: Record<SkinProblem, string> = {
      invalid: strings.skin.errors.invalid,
      limited: strings.skin.errors.limited,
      'not-found': strings.skin.errors.notFound,
      unavailable: strings.skin.errors.unavailable,
    };
    for (const problem of ['invalid', 'limited', 'not-found', 'unavailable'] as const) {
      const page = renderInteractionPage({ ...allMethods, skinProblem: problem });

      expect(page).toContain('value="skin" data-method-choice checked');
      expect(page).toContain(`id="skin-error" role="alert">${messages[problem]}</p>`);
      expect(page).toContain('aria-describedby="skin-error skin-hint" aria-invalid="true"');
      expect(positionOf(page, 'id="skin-error"')).toBeGreaterThan(
        positionOf(page, 'data-method-panel="skin"'),
      );
    }
  });

  it('gives every skin step its own control and one primary button', (): void => {
    const page = renderInteractionPage({
      ...allMethods,
      skinChallenge: { hasOriginalSkin: true, model: 'slim', username: 'VerifiedPlayer' },
    });
    const panel = page.slice(positionOf(page, 'data-method-panel="skin"'));

    expect(panel).toContain('<strong><bdi>VerifiedPlayer</bdi></strong>');
    expect(panel).toContain(
      'class="button button-secondary" href="/interaction/interaction-id/skin/original-download"',
    );
    expect(panel).toContain('class="button" href="/interaction/interaction-id/skin/download"');
    expect(panel).toContain('choose the <strong>Slim</strong> model');
    expect(panel).toContain('action="/interaction/interaction-id/skin/discard"');
    expect(page).toContain('data-status-url="/interaction/interaction-id/skin/status"');
    expect(page).toContain('value="skin" data-method-choice checked');
  });

  it('asks nobody to save a skin they do not have', (): void => {
    const page = renderInteractionPage({
      ...allMethods,
      skinChallenge: { hasOriginalSkin: false, model: 'classic', username: 'VerifiedPlayer' },
    });

    expect(page).not.toContain('original-download');
    expect(page).not.toContain(strings.skin.backupStep);
    expect(page).toContain('choose the <strong>Classic</strong> model');
  });

  it('renders a head preview wired to the avatar endpoint', (): void => {
    const page = renderInteractionPage({ ...baseInput, allowsSkinVerification: true });

    expect(page).toContain('data-skin-avatar');
    expect(page).toContain(
      'data-avatar-url-template="/api/avatars/{uuid}/face?size=64&amp;layers=all"',
    );
  });

  it('retries only what can recover and lets the server decide the rest', (): void => {
    expect(interactionScript).toContain(
      'response.status === 404 || response.status === 409 || response.status === 410',
    );
    expect(interactionScript).toContain('window.location.replace(window.location.pathname)');
    expect(interactionScript).toContain("window.addEventListener('focus', checkNow)");
    expect(interactionScript).toContain('if (checking || ended) return;');
    // The shared copy script serves the address, a second handler would run twice.
    expect(interactionScript).not.toContain('clipboard');
  });
});

describe('the player in question', (): void => {
  it.each([
    ['confirm', { ...baseInput, verifiedPlayer }, strings.confirmation.heading, 'not-you'],
    [
      'consent',
      { ...baseInput, accountName: 'VerifiedPlayer', kind: 'consent' as const },
      strings.signedInAs,
      'switch',
    ],
  ])('is named right after the %s heading, before the way out', (_name, input, label, action) => {
    const identity = /<div class="signin-identity">([\s\S]*?)<\/div>/u.exec(
      renderInteractionPage(input),
    )?.[1];
    const order = [
      label,
      'id="signin-player"><bdi>VerifiedPlayer</bdi>',
      `action="/interaction/interaction-id/${action}"`,
    ].map((text) => positionOf(identity ?? '', text));

    expect(order).toEqual(order.toSorted((left, right) => left - right));
  });
});

describe('confirm step', (): void => {
  it('asks for the player first, with a way out beside the name', (): void => {
    const page = renderInteractionPage({ ...baseInput, code: 'ABCDEFGH', verifiedPlayer });

    expect(positionOf(page, strings.confirmation.heading)).toBeLessThan(
      positionOf(page, 'signin-receives'),
    );
    expect(page).toContain('<bdi>VerifiedPlayer</bdi>');
    expect(page).toContain(`/api/avatars/${verifiedPlayer.uuid}/face?size=64&amp;layers=all`);
    expect(page).toContain('action="/interaction/interaction-id/complete"');
    expect(page).toContain('action="/interaction/interaction-id/not-you"');
    expect(page).toContain(strings.confirmation.notYou);
  });

  it('hides the method picker and join address while confirmation is pending', (): void => {
    const page = renderInteractionPage({
      ...allMethods,
      skinChallenge: { hasOriginalSkin: true, model: 'slim', username: 'VerifiedPlayer' },
      verifiedPlayer,
    });

    expect(page).not.toContain('data-method-panel');
    expect(page).not.toContain('data-status-url');
    expect(page).not.toContain('ABCDEFGH');
    expect(page).not.toContain('<script');
  });

  it('escapes a verified username that contains markup', (): void => {
    const page = renderInteractionPage({
      ...baseInput,
      verifiedPlayer: { uuid: verifiedPlayer.uuid, username: '<img src=x onerror=alert(1)>' },
    });

    expect(page).not.toContain('<img src=x onerror=alert(1)>');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('asks for the code only when the verification requires it', (): void => {
    const withCode = renderInteractionPage({
      ...baseInput,
      requiresConfirmCode: true,
      verifiedPlayer,
    });
    const withoutCode = renderInteractionPage({ ...baseInput, verifiedPlayer });

    const field = /<input class="signin-code"[^>]*>/u.exec(withCode)?.[0];
    expect(field).toContain('name="code"');
    expect(field).toContain('autocapitalize="characters"');
    expect(field).toContain('aria-describedby="confirm-code-hint signin-player"');
    expect(field).not.toContain('value=');
    expect(field).not.toContain('autofocus');
    expect(withCode).toContain('<form class="field" id="signin-grant"');
    // The button sits in the bar, so it names the form that Enter submits.
    expect(withCode).toContain('<button class="button" type="submit" form="signin-grant">');
    expect(withoutCode).not.toContain('name="code"');
    expect(withoutCode).not.toContain(strings.confirmation.codeLabel);
  });

  it('ties a rejected code to its field', (): void => {
    const page = renderInteractionPage({
      ...baseInput,
      confirmProblem: 'incorrect',
      requiresConfirmCode: true,
      verifiedPlayer,
    });

    expect(page).toContain(
      `id="confirm-code-error" role="alert">${strings.confirmation.codeMismatch}</p>`,
    );
    expect(page).toContain(
      'aria-describedby="confirm-code-error confirm-code-hint signin-player" aria-invalid="true"',
    );
  });
});

describe('consent step', (): void => {
  it('names the account and offers another one, without any verification method', (): void => {
    const page = renderInteractionPage({
      ...allMethods,
      accountName: 'VerifiedPlayer',
      kind: 'consent',
    });

    expect(page).toContain(strings.signedInAs);
    expect(page).toContain('<bdi>VerifiedPlayer</bdi>');
    expect(page).toContain('action="/interaction/interaction-id/switch"');
    expect(page).toContain(strings.changeAccount);
    expect(page).not.toContain('data-method-panel');
    expect(page).not.toContain('ABCDEFGH');
  });

  it('leaves the name out when the account is not known', (): void => {
    const page = renderInteractionPage({ ...baseInput, kind: 'consent' });

    expect(page).not.toContain(strings.signedInAs);
    expect(page).toContain(strings.changeAccount);
  });
});

describe('pages that report an outcome', (): void => {
  const input = { brand: 'CraftLogin', footer: 'Footer', heading: 'Heading', title: 'Title' };

  it('puts the mark above the heading in the colour of the outcome', (): void => {
    for (const tone of ['danger', 'neutral', 'success'] as const) {
      const page = renderOAuthErrorPage({ ...input, lead: 'Lead', tone });
      expect(positionOf(page, `message-icon message-icon-${tone}`)).toBeLessThan(
        positionOf(page, '<h1'),
      );
      expect(signInSurfaceStyles).toContain(`.message-icon-${tone} {`);
    }
    expect(renderOAuthErrorPage({ ...input, lead: 'Lead' })).toContain('message-icon-danger');
  });

  it('escapes the lead, links its tokens, and draws icons only on request', (): void => {
    const page = renderOAuthErrorPage({
      ...input,
      action: { href: '/a', kind: 'link', label: 'First', primary: true },
      lead: '<b>Write</b> to {contact}.',
      leadLinks: { contact: { href: 'mailto:help@example.com', label: 'help@example.com' } },
      secondaryAction: { href: '/b', icon: 'home', kind: 'link', label: 'Second' },
    });

    expect(page).toContain(
      '&lt;b&gt;Write&lt;/b&gt; to <a href="mailto:help@example.com">help@example.com</a>.',
    );
    expect(page).toContain('<a class="button" href="/a">First</a>');
    expect(page).toMatch(
      /<a class="button button-secondary" href="\/b"><svg[^>]*>.*<\/svg>Second/u,
    );
  });

  it('reveals a way back only through the script that can go back', (): void => {
    const page = renderOAuthErrorPage({
      ...input,
      action: { kind: 'back', label: 'Go back' },
      lead: 'Lead',
    });

    expect(page).toContain('<div class="consent-actions" hidden>');
    expect(page).toContain('data-go-back hidden>Go back</button>');
    expect(page).toContain('/assets/interaction.js');
  });

  it('explains a missing Java Edition plainly and offers both ways on', (): void => {
    const page = renderMicrosoftOAuthResultPage({
      interactionId: 'interaction-id',
      kind: 'ownership-required',
    });

    expect(page).toContain('We could not find Minecraft: Java Edition on this Microsoft account.');
    expect(page).toContain('<a class="button" href="/interaction/interaction-id/microsoft/start">');
    expect(page).toContain('href="/interaction/interaction-id">Use another method</a>');
  });
});
