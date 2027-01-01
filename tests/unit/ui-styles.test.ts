import { describe, expect, it } from 'vitest';

import { accountStyles } from '../../src/api/account-assets.js';
import {
  renderAccountDeletedPage,
  renderAccountDeletionFailedPage,
  renderAccountDeletePage,
  renderAccountPage,
  renderAccountSignInPage,
} from '../../src/api/account-page.js';
import type { RegisteredApp } from '../../src/api/app-registration.js';
import { renderAutoForwardPage } from '../../src/api/auto-forward-page.js';
import {
  renderConsoleSignedOutPage,
  renderDeveloperBlockedPage,
} from '../../src/api/console/access-pages.js';
import {
  renderAllApplicationsPage,
  renderReviewQueuePage,
} from '../../src/api/console/admin-app-pages.js';
import { renderApplicationsPage } from '../../src/api/console/applications-page.js';
import { renderSecretResetPage } from '../../src/api/console/client-secret.js';
import {
  renderBlockDeveloperPage,
  renderDeleteApplicationPage,
  renderRemoveVerificationPage,
  renderResetSecretPage,
  renderSkinSignInPage,
} from '../../src/api/console/confirm-pages.js';
import {
  renderDeveloperPage,
  renderDevelopersPage,
} from '../../src/api/console/developers-pages.js';
import { renderGeneralPage } from '../../src/api/console/general-page.js';
import {
  renderApplicationLimitPage,
  renderCreatedApplicationPage,
  renderNewApplicationPage,
} from '../../src/api/console/new-application-page.js';
import { renderOAuth2Page } from '../../src/api/console/oauth2-page.js';
import { renderSessionsPage } from '../../src/api/console/sessions-page.js';
import type { ConsoleViewer } from '../../src/api/console/shell.js';
import { renderVerificationPage } from '../../src/api/console/verification-page.js';
import { developerStyles } from '../../src/api/developer-assets.js';
import { docsStyles } from '../../src/api/docs-assets.js';
import { renderDocsPage } from '../../src/api/docs-page.js';
import { renderErrorPage } from '../../src/api/error-page.js';
import { interactionScript, interactionStyles } from '../../src/api/interaction-assets.js';
import { renderInteractionErrorPage } from '../../src/api/interaction-error-page.js';
import { permissionsForScope, renderInteractionPage } from '../../src/api/interaction-page.js';
import { landingStyles } from '../../src/api/landing-assets.js';
import { renderLandingPage } from '../../src/api/landing-page.js';
import { legalStyles } from '../../src/api/legal-assets.js';
import { renderLegalPage } from '../../src/api/legal-page.js';
import {
  renderLogoutPage,
  renderSignedOutPage,
  renderStillSignedInPage,
} from '../../src/api/logout-page.js';
import { renderMicrosoftOAuthResultPage } from '../../src/api/microsoft-oauth-result-page.js';
import { swaggerThemeStyles } from '../../src/api/swagger-theme.js';
import { uiBaseStyles } from '../../src/api/ui/base.js';
import { uiControlStyles } from '../../src/api/ui/controls.js';
import { signInSurfaceStyles } from '../../src/api/ui/surface.js';
import { uiTokenStyles } from '../../src/api/ui/tokens.js';
import type { ManagedApp } from '../../src/developers/app-management.js';
import type { DeveloperListEntry } from '../../src/developers/developer-repository.js';
import { english } from '../../src/locales/en.js';
import {
  VERIFICATION_CODE_ALPHABET,
  VERIFICATION_CODE_LENGTH,
} from '../../src/verification/code.js';

const pageStyles = [
  landingStyles,
  docsStyles,
  interactionStyles,
  developerStyles,
  legalStyles,
  accountStyles,
];

const developerUuid = '123e4567-e89b-42d3-a456-426614174000';

const developerAccess: DeveloperListEntry = {
  appCount: 2,
  createdAt: '2025-01-02T03:04:05.000Z',
  role: 'developer',
  uuid: developerUuid,
  verified: true,
};

const managedApp: ManagedApp = {
  clientId: 'cl_fixture_maps',
  clientType: 'confidential',
  createdAt: '2025-01-02T03:04:05.000Z',
  id: '123e4567-e89b-42d3-a456-426614174001',
  name: 'Fixture Cartography Studio',
  ownerUuid: developerUuid,
  redirectUris: ['https://maps.example.com/oauth/callback'],
  revision: 0,
  skinVerificationEnabled: false,
  verification: 'none',
};

const pendingApp: ManagedApp = {
  ...managedApp,
  clientId: 'cl_fixture_pending',
  id: '223e4567-e89b-42d3-a456-426614174002',
  name: 'Pending Review Application',
  verification: 'requested',
  verificationNote: 'We run the community event server.',
  verificationRequestedAt: '2025-01-05T03:04:05.000Z',
};

const iconApp: ManagedApp = {
  ...managedApp,
  iconHash: 'a'.repeat(64),
};

const registeredConfidential: RegisteredApp = {
  clientId: 'cl_fixture_confidential',
  clientSecret: 'fixture-client-secret',
  clientType: 'confidential',
  createdAt: '2025-01-02T03:04:05.000Z',
  id: '323e4567-e89b-42d3-a456-426614174003',
  name: 'Confidential Fixture',
  redirectUris: ['https://app.example.com/oauth/callback'],
};

const registeredPublic: RegisteredApp = {
  clientId: 'cl_fixture_public',
  clientType: 'public',
  createdAt: '2025-01-02T03:04:05.000Z',
  id: '423e4567-e89b-42d3-a456-426614174004',
  name: 'Public Fixture',
  redirectUris: ['https://spa.example.com/callback'],
};

const developer: ConsoleViewer = {
  csrfToken: 'csrf-token',
  role: 'developer',
  username: 'VerifiedPlayer',
  uuid: developerUuid,
};
const administrator: ConsoleViewer = { ...developer, pendingReviews: 1, role: 'admin' };
const playerNames = new Map([[developerUuid, 'VerifiedPlayer']]);
const onePage = { page: 1, pageCount: 1, total: 1 };

const consolePages: readonly { readonly html: string; readonly name: string }[] = [
  { html: renderApplicationsPage({ apps: [], viewer: developer }), name: 'console empty list' },
  {
    html: renderApplicationsPage({ apps: [iconApp, pendingApp], viewer: administrator }),
    name: 'console list',
  },
  { html: renderNewApplicationPage({ viewer: developer }), name: 'console new application' },
  { html: renderApplicationLimitPage(developer), name: 'console application limit' },
  {
    html: renderCreatedApplicationPage(registeredConfidential, developer),
    name: 'console created confidential',
  },
  {
    html: renderCreatedApplicationPage(registeredPublic, developer),
    name: 'console created public',
  },
  { html: renderGeneralPage({ app: iconApp, viewer: developer }), name: 'console general' },
  { html: renderOAuth2Page({ app: managedApp, viewer: developer }), name: 'console OAuth2' },
  {
    html: renderVerificationPage({ app: managedApp, viewer: developer }),
    name: 'console verification request',
  },
  {
    html: renderVerificationPage({ app: pendingApp, viewer: administrator }),
    name: 'console verification decision',
  },
  { html: renderDeleteApplicationPage(managedApp, developer), name: 'console delete application' },
  { html: renderResetSecretPage(managedApp, developer), name: 'console reset secret' },
  {
    html: renderSecretResetPage(managedApp, 'fixture-client-secret', developer),
    name: 'console new secret',
  },
  { html: renderSkinSignInPage(managedApp, developer), name: 'console skin sign-in' },
  {
    html: renderRemoveVerificationPage(managedApp, administrator, 'VerifiedPlayer'),
    name: 'console remove verification',
  },
  {
    html: renderReviewQueuePage({
      pending: { apps: [pendingApp], total: 1 },
      playerNames,
      viewer: administrator,
    }),
    name: 'console review queue',
  },
  {
    html: renderAllApplicationsPage({
      apps: { ...onePage, items: [managedApp] },
      playerNames,
      query: '',
      viewer: administrator,
    }),
    name: 'console all applications',
  },
  {
    html: renderDevelopersPage({
      blockedOnly: false,
      developers: { ...onePage, items: [developerAccess] },
      query: '',
      viewer: administrator,
    }),
    name: 'console developers',
  },
  {
    html: renderDeveloperPage({
      developer: developerAccess,
      username: 'VerifiedPlayer',
      uuid: developerUuid,
      viewer: administrator,
    }),
    name: 'console developer',
  },
  {
    html: renderBlockDeveloperPage(developerUuid, administrator, developerAccess),
    name: 'console block developer',
  },
  { html: renderSessionsPage({ sessions: [], viewer: developer }), name: 'console sessions' },
  { html: renderDeveloperBlockedPage(), name: 'console blocked account' },
  { html: renderConsoleSignedOutPage(), name: 'console signed out' },
];

function captureRenderedBody(
  render: (context: Parameters<typeof renderLogoutPage>[0]) => void,
): string {
  const context = { body: '', set: (): void => undefined, type: '' };
  render(context);
  return context.body;
}

const documentPages: readonly { readonly html: string; readonly name: string }[] = [
  { html: renderLandingPage({ showDocumentation: true }), name: 'landing' },
  { html: renderDocsPage(), name: 'docs' },
  { html: renderLegalPage('privacy'), name: 'legal privacy' },
  { html: renderLegalPage('terms'), name: 'legal terms' },
  ...consolePages,
  {
    html: renderInteractionPage({
      appName: 'Maps & More',
      code: 'ABCDEFGH',
      interactionId: 'interaction-id',
      kind: 'login',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid profile offline_access',
    }),
    name: 'interaction online',
  },
  {
    html: renderInteractionPage({
      allowsMicrosoftVerification: true,
      allowsSkinVerification: true,
      appName: 'Maps & More',
      code: 'ABCDEFGH',
      interactionId: 'interaction-id',
      kind: 'login',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid',
    }),
    name: 'interaction all methods',
  },
  {
    html: renderInteractionPage({
      appName: 'Maps & More',
      interactionId: 'interaction-id',
      kind: 'login',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid',
      allowsSkinVerification: true,
      skinChallenge: { hasOriginalSkin: true, model: 'slim', username: 'VerifiedPlayer' },
    }),
    name: 'interaction skin pending',
  },
  { html: renderInteractionErrorPage('expired'), name: 'interaction error' },
  {
    html: renderInteractionPage({
      accountName: 'VerifiedPlayer',
      appName:
        'An Extremely Long Application Name <Script> & "Quotes" That Keeps Going Past Any Sensible Width',
      interactionId: 'interaction-id',
      kind: 'consent',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid',
    }),
    name: 'interaction consent long name',
  },
  {
    html: renderInteractionPage({
      appName: 'Maps & More',
      interactionId: 'interaction-id',
      kind: 'login',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid profile',
      verifiedPlayer: { uuid: developerUuid, username: 'VerifiedPlayer' },
    }),
    name: 'interaction verified confirmation',
  },
  ...(['ownership-required', 'temporarily-unavailable', 'rejected'] as const).map(
    (kind): { readonly html: string; readonly name: string } => ({
      html: renderMicrosoftOAuthResultPage({ interactionId: 'interaction-id', kind }),
      name: `microsoft result ${kind}`,
    }),
  ),
  {
    html: renderMicrosoftOAuthResultPage({ kind: 'expired' }),
    name: 'microsoft result expired',
  },
  {
    html: renderAutoForwardPage('https://client.example.com/callback?code=abc'),
    name: 'auto forward',
  },
  {
    html: captureRenderedBody((context): void => {
      renderLogoutPage(
        context,
        '<form id="op.logoutForm" method="post" action="/oauth2/logout"><input type="hidden" name="xsrf" value="fixture"></form>',
      );
    }),
    name: 'logout',
  },
  {
    html: captureRenderedBody((context): void => {
      renderSignedOutPage(context, { consoleSession: true });
    }),
    name: 'logout success',
  },
  { html: captureRenderedBody(renderStillSignedInPage), name: 'logout declined' },
  {
    html: renderAccountPage({
      accountUuid: developerUuid,
      notice: 'revoked',
      services: [
        {
          clientId: 'cl_fixture_maps',
          name: 'Maps & More',
          revokeToken: 'revoke-token',
          scopes: ['openid', 'profile', 'offline_access'],
          sessionCount: 2,
          signedInAtSeconds: 1_757_000_000,
          validUntil: new Date('2027-01-05T10:00:00Z'),
          verified: true,
        },
      ],
      signedInAtSeconds: 1_757_000_000,
      username: 'VerifiedPlayer',
    }),
    name: 'account',
  },
  {
    html: renderAccountDeletePage({
      accountUuid: developerUuid,
      apps: { deletedApps: 3, keptApps: 1 },
      deleteToken: 'delete-token',
    }),
    name: 'account delete',
  },
  { html: renderAccountDeletionFailedPage(), name: 'account deletion failed' },
  {
    html: renderErrorPage({ message: 'Not allowed', path: '/account/delete', statusCode: 403 }),
    name: 'error',
  },
  { html: renderAccountDeletedPage(), name: 'account deleted' },
  { html: renderAccountSignInPage({ failed: true }), name: 'account sign-in' },
];

describe('shared UI styles', (): void => {
  it('keeps every page flat, dark, and on the shared shapes', (): void => {
    for (const styles of pageStyles) {
      expect(styles).toContain('color-scheme: dark');
      expect(styles).toContain('@font-face');
      expect(styles).toContain('font-family: "Geist"');
      expect(styles).toContain(':focus-visible');
      expect(styles).not.toContain('box-shadow');
      expect(styles).not.toContain('clamp(');
      expect(styles).not.toContain('text-transform');
      expect(styles).not.toMatch(/https?:\/\//u);
      // Corners are stepped like the pixels of the game and never round.
      expect(styles).not.toContain('border-radius');
    }
  });

  it('draws every frame with the color of its border around the stepped corners', (): void => {
    for (const styles of pageStyles) {
      for (const [rule] of styles.matchAll(
        /[^{}]+\{[^{}]*border: 2px solid var\(--edge\)[^{}]*\}/gu,
      )) {
        expect(rule).toContain('--edge:');
        expect(rule).toContain('clip-path: var(--pixel-clip)');
        // The shorthand would remove the bars that close the corners.
        expect(rule).not.toMatch(/\n\s*background: /u);
      }
    }
    // The clip must not cut the focus ring away.
    expect(uiBaseStyles).toMatch(
      /:root :focus-visible:not\(\.visually-hidden\) \{\s*clip-path: none;/u,
    );
  });

  it('moves pictures and fills only when motion is allowed', (): void => {
    for (const styles of pageStyles) {
      const still = styles.replaceAll(
        /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/gu,
        '',
      );
      expect(still).not.toMatch(/\n\s*animation:|@view-transition/u);
    }
  });

  it('avoids inline styling and specificity escape hatches', (): void => {
    for (const styles of [...pageStyles, swaggerThemeStyles]) {
      expect(styles).not.toContain('!important');
      expect(styles).not.toContain('overflow-x: clip');
    }
    // The shared backdrop belongs to the body, so it needs no escape from a centered column.
    expect(uiBaseStyles).toMatch(/\.page-backdrop::before \{\s*position: absolute;\s*inset: 0;/u);
    expect(uiBaseStyles).not.toContain('50vw');
    // On the body, a cut at the edge of the window would stop the page from scrolling.
    expect(/\.page-backdrop \{[^}]*\}/u.exec(uiBaseStyles)?.[0]).not.toContain('overflow');
  });

  it('keeps the OpenAPI documentation on the shared tokens and family', (): void => {
    expect(swaggerThemeStyles).toContain('font-family: "Geist"');
    expect(swaggerThemeStyles).toContain('font-family: var(--font-mono)');
    // Swagger UI ships shadows; the theme may only remove them.
    expect(swaggerThemeStyles.replaceAll('box-shadow: none;', '')).not.toContain('box-shadow');
    expect(swaggerThemeStyles).toContain('background: var(--surface)');
    expect(swaggerThemeStyles).toContain('border-color: var(--line)');
    // Swagger UI draws its icons in black. They follow the text color, so `fill` has no effect.
    expect(swaggerThemeStyles).toMatch(
      /\.authorization__btn,\s*\.swagger-ui \.expand-methods,\s*\.swagger-ui \.expand-operation,\s*\.swagger-ui \.opblock-control-arrow \{\s*color: var\(--muted\);/u,
    );
    expect(swaggerThemeStyles).not.toContain('fill:');
    expect(swaggerThemeStyles).toMatch(
      /\.responses-inner,\s*\.swagger-ui \.table-container \{\s*overflow-x: auto;/u,
    );
    for (const match of swaggerThemeStyles.matchAll(/border-radius:\s*([^;]+);/gu)) {
      expect(match[1]?.trim()).toBe('0');
    }
  });

  it('keeps accessibility overrides in place', (): void => {
    expect(uiBaseStyles).toContain('prefers-reduced-motion: reduce');
    expect(uiBaseStyles).toContain('forced-colors: active');
  });

  it('keeps green a signal instead of decoration', (): void => {
    const buttonRule = /\.button \{[\s\S]*?\}/u.exec(uiControlStyles)?.[0] ?? '';
    const addressRule = /\.signin-address \{[\s\S]*?\}/u.exec(signInSurfaceStyles)?.[0] ?? '';

    expect(buttonRule).not.toContain('--accent');
    expect(addressRule).not.toContain('--accent');
    expect(uiTokenStyles).not.toContain('--warning');
    expect(uiTokenStyles).not.toContain('--accent-ink');
    expect(uiTokenStyles).toContain('--control');
  });

  it('keeps the join address on one line in Firefox', (): void => {
    const addressRule = /\.signin-address \{[\s\S]*?\}/u.exec(signInSurfaceStyles)?.[0] ?? '';

    // Firefox makes two items of a text with <wbr> in it, one below the other.
    expect(addressRule).toContain('display: block;');
    expect(addressRule).not.toMatch(/\b(?:flex|grid)\b/u);
  });

  it('scrolls the phone navigation to a focused link at its edge', (): void => {
    const [, narrow = ''] = uiControlStyles.split('@media (max-width: 58rem) {');

    expect(/\.side-nav \{[\s\S]*?\}/u.exec(narrow)?.[0]).toContain('scroll-padding-inline: 50%;');
  });

  it('keeps a stable hidden-attribute contract', (): void => {
    expect(uiBaseStyles).toContain('[hidden]:not([hidden="until-found"])');
    for (const styles of pageStyles) {
      expect(styles).not.toContain('[data-method-panel][hidden]');
      expect(styles).not.toContain('.signin-continue[hidden]');
      expect(styles).not.toContain('display: none !important');
    }
    expect(uiControlStyles).toContain(
      'input:where(:not([type="radio"], [type="checkbox"], [type="hidden"]))',
    );
    expect(uiControlStyles).not.toContain('input[type="hidden"] {');
  });

  it('marks destructive navigation with an explicit danger-quiet variant', (): void => {
    expect(uiControlStyles).toContain('.button-danger-quiet');
    const account = documentPages.find((page) => page.name === 'account')?.html ?? '';
    expect(account).toContain('class="button button-danger" href="/account/delete"');
    expect(account).toMatch(/button-danger-quiet" type="submit">Disconnect/u);
    const general = renderGeneralPage({ app: managedApp, viewer: developer });
    expect(general).toContain('class="button button-danger" href="/developers/apps/');
    const confirm = renderDeleteApplicationPage(managedApp, developer);
    expect(confirm).toContain('<button class="button button-danger" type="submit">');
    expect(confirm.match(/button-danger/gu)).toHaveLength(1);
  });

  it('stacks the endpoint tables on phones and keeps their table semantics', (): void => {
    const docs = renderDocsPage();
    for (const group of english.docs.api.groups) {
      expect(docs).toContain(
        `<table class="table docs-endpoints" role="table" aria-label="${group.heading}">`,
      );
    }
    const endpointCount = english.docs.api.groups.flatMap((group) => group.endpoints).length;
    expect(docs.match(/role="rowheader"/gu)).toHaveLength(endpointCount);
    expect(docs.match(/role="columnheader"/gu)).toHaveLength(3 * english.docs.api.groups.length);
    expect(docs.match(/role="cell"/gu)).toHaveLength(2 * endpointCount);
    // The table fits every width, so nothing in the docs scrolls sideways.
    expect(docs).not.toContain('table-scrollable');
    expect(docsStyles).toMatch(/\.docs-endpoints tbody tr \{\s*display: grid;/u);
  });

  it('keeps tables framed and still', (): void => {
    expect(uiControlStyles).toMatch(
      /\.table \{[^}]*--edge: var\(--line-strong\);\s*border: 2px solid/u,
    );
    expect(uiControlStyles).toContain('.table thead th');
    expect(uiControlStyles).not.toContain('tbody tr:hover');
  });

  it('builds panels from the shared card classes', (): void => {
    const landing = renderLandingPage({ showDocumentation: true });
    expect(landing).toContain('class="card proof"');
    expect(landing).toContain('class="card payload"');
    expect(landing).toContain('class="card card-flush bench"');
    expect(landing).toContain('class="card start-band"');

    const list = renderApplicationsPage({ apps: [managedApp], viewer: developer });
    expect(list).toContain(`<a class="card app-card" href="/developers/apps/${managedApp.id}">`);
    const queue = renderReviewQueuePage({
      pending: { apps: [pendingApp], total: 1 },
      playerNames,
      viewer: administrator,
    });
    expect(queue).toContain('class="card console-request"');
    expect(renderDeleteApplicationPage(managedApp, developer)).toContain(
      'class="card console-confirm"',
    );
  });

  it('keeps the progressive-enhancement script and motion tokens aligned', (): void => {
    expect(interactionScript).toContain('data-status-url');
    for (const styles of [...pageStyles, swaggerThemeStyles]) {
      expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
      expect(styles).toContain('--motion-duration: 0s');
    }
  });

  it('shows a few avatar samples on the landing page and every view in the docs', (): void => {
    const landing = renderLandingPage({ showDocumentation: true });
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/face');
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/bust');
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/body');
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/side');
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/back');
    expect(landing).toContain('/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/wings');
    expect(landing).not.toContain('/duo');
    expect(landing).not.toContain('/processed-skin');

    const docs = renderDocsPage();
    for (const view of english.docs.avatars.views) {
      expect(docs).toContain(`/api/avatars/4a11ca60-63b6-451f-82eb-50119d8e5052/${view.name}`);
      expect(docs).toContain(view.detail);
    }
  });

  it('demonstrates the join and the kick without rotating between methods', (): void => {
    const landing = renderLandingPage({ showDocumentation: true });
    expect(landing).toContain('<ol class="handoff">');
    expect(landing.match(/<div class="demo-window" aria-hidden="true">/gu)).toHaveLength(3);

    // The join and the kick share the middle window, so neither is ever off screen.
    expect(landing.match(/class="demo-join"/gu)).toHaveLength(1);
    expect(landing.match(/class="demo-body demo-kick"/gu)).toHaveLength(1);
    expect(landing).not.toContain('data-method');
    expect(landing).not.toContain('role="tab');
    expect(landing).not.toContain('method-switch');

    const code = /([A-Z0-9]+)\.craftlogin\.com/u.exec(landing)?.[1] ?? '';
    expect(code).toHaveLength(VERIFICATION_CODE_LENGTH);
    expect(code).toMatch(new RegExp(`^[${VERIFICATION_CODE_ALPHABET}]+$`, 'u'));

    const h1Index = landing.indexOf('<h1');
    const flowIndex = landing.indexOf('id="flow-heading"');
    const h3Index = landing.indexOf('<h3');
    expect(h1Index).toBeGreaterThanOrEqual(0);
    expect(h1Index).toBeLessThan(flowIndex);
    expect(flowIndex).toBeLessThan(h3Index);

    expect(landingStyles).toContain('@media (prefers-reduced-motion: no-preference)');
    expect(landingStyles).toContain('forced-colors: active');
  });
});

describe('page accessibility contract', (): void => {
  it('renders every page from the same accessible document shell', (): void => {
    for (const page of documentPages) {
      const { html, name } = page;
      expect(html.match(/<h1[\s>]/gu), name).toHaveLength(1);
      expect(html.match(/<main[\s>]/gu), name).toHaveLength(1);
      expect(html, name).toContain('<a class="skip-link" href="#main">');
      expect(html, name).toContain(
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
      );
      expect(html, name).toMatch(/<link rel="stylesheet" href="\/assets\/[a-z]+\.css">/u);
      // Reading and working pages stay plain. Only the narrow pages stand in the void.
      const narrow = html.includes('<body class="page-narrow');
      expect(html.includes('page-backdrop'), name).toBe(narrow);
      expect(html, name).not.toContain('<style');
      expect(html, name).not.toMatch(/\sstyle\s*=/iu);
      expect(html, name).not.toMatch(/\son[a-z]+\s*=/iu);
      expect(html, name).toContain(
        '<link rel="icon" type="image/webp" href="/favicon-96x96.webp" sizes="96x96" />',
      );
      expect(html, name).toContain(
        '<link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />',
      );
      expect(html, name).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
      expect(html, name).toContain('<link rel="shortcut icon" href="/favicon.ico" />');
      expect(html, name).toContain(
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
      );
      expect(html, name).toContain('<link rel="manifest" href="/site.webmanifest" />');
      expect(html, name).toContain('<meta name="theme-color" content="#090c0e">');
    }
  });

  it('renders the sign-in surface with a skip link and a live status region', (): void => {
    const html = renderInteractionPage({
      appName: 'Maps & More',
      code: 'ABCDEFGH',
      interactionId: 'interaction-id',
      minecraftBaseDomain: 'craftlogin.com',
      kind: 'login',
      redirectHost: 'maps.example.com',
      scope: 'openid profile offline_access',
    });

    expect(html).toContain('class="skip-link"');
    expect(html).toContain('<main');
    expect(html).toContain('id="verification-heading"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-copy-target');
    expect(html).toContain('/assets/copy-button.js');
    expect(html).toContain('Maps &amp; More');
    expect(html).not.toContain('<strong>');
    expect(html).toContain(english.interaction.receivesDisclosure);
    expect(html).toContain(english.interaction.scopeOffline);
    expect(html).toContain('action="/interaction/interaction-id/abort"');
    // Nothing is granted before the player saw which account was verified.
    expect(html).not.toContain('action="/interaction/interaction-id/complete"');
    expect(html).toContain('name="color-scheme" content="dark"');
    expect(html).toContain('rel="icon"');
    expect(html).toContain('<body class="page-narrow page-backdrop">');
  });

  it('keeps escaped application text and unchanged form actions', (): void => {
    const consent = renderInteractionPage({
      accountName: 'VerifiedPlayer',
      appName: 'A Very Long Application Name <Script> & "Quotes" Without End For Wrapping Checks',
      interactionId: 'interaction-id',
      kind: 'consent',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid',
    });
    expect(consent).not.toContain('<Script>');
    expect(consent).toContain('&lt;Script&gt;');
    expect(consent).toContain('&quot;Quotes&quot;');
    expect(consent).toContain('action="/interaction/interaction-id/abort"');
    expect(consent).toContain('action="/interaction/interaction-id/switch"');
    expect(consent).toContain('action="/interaction/interaction-id/complete"');

    const request = renderVerificationPage({ app: managedApp, viewer: developer });
    expect(request).toContain(`action="/developers/apps/${managedApp.id}/verification"`);

    const block = renderBlockDeveloperPage(developerUuid, administrator, undefined);
    expect(block).toContain(`action="/developers/admin/developers/${developerUuid}/block"`);

    const general = renderGeneralPage({ app: iconApp, viewer: developer });
    expect(general).toContain(`action="/developers/apps/${managedApp.id}/icon"`);
  });

  it('shows the signed-in account with its face and a way to change it', (): void => {
    const html = renderInteractionPage({
      accountAvatarUrl: '/avatar.png',
      accountName: 'VerifiedPlayer',
      appName: 'Community Map',
      interactionId: 'interaction-id',
      kind: 'consent',
      minecraftBaseDomain: 'craftlogin.com',
      redirectHost: 'maps.example.com',
      scope: 'openid',
    });

    expect(html).toContain('<img class="signin-face" src="/avatar.png" alt=""');
    expect(html).toContain('id="signin-player"><bdi>VerifiedPlayer</bdi></p>');
    expect(html).toContain('Signed in as');
    expect(html).toContain('Use a different account');
  });

  it('gives every console control a visible label or an accessible name', (): void => {
    for (const { html, name } of consolePages) {
      const ids = new Set([...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]));
      for (const [control] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/gu)) {
        if (/type="(?:hidden|radio)"/u.test(control)) {
          continue;
        }
        const id = /\bid="([^"]+)"/u.exec(control)?.[1] ?? '';
        expect(html, `${name}: ${control}`).toContain(`for="${id}"`);
        // A hint or error that is announced has to exist on the page.
        for (const target of /aria-describedby="([^"]+)"/u.exec(control)?.[1]?.split(' ') ?? []) {
          expect(ids.has(target), `${name}: ${target}`).toBe(true);
        }
      }
    }
  });

  it('adds link preview tags only when a route declares the page public', (): void => {
    for (const { html, name } of documentPages) {
      expect(html, name).not.toMatch(/property="og:|name="twitter:|rel="canonical"/u);
    }
  });

  it('keeps the brand image as the single accessible name', (): void => {
    for (const page of documentPages) {
      expect(page.html, page.name).toContain('alt="CraftLogin"');
      expect(page.html, page.name).not.toContain('<span class="visually-hidden">CraftLogin</span>');
    }
  });
});

describe('interaction consent permissions', (): void => {
  it('describes known scopes and falls back to code for unknown scopes', (): void => {
    expect(permissionsForScope('openid profile')).toEqual([
      { kind: 'text', text: english.interaction.scopeIdentity },
    ]);
    expect(permissionsForScope('openid custom')).toEqual([
      { kind: 'text', text: english.interaction.scopeUuid },
      { code: 'custom', kind: 'code' },
    ]);
    expect(permissionsForScope('profile custom')).toEqual([
      { kind: 'text', text: english.interaction.scopeIdentity },
      { code: 'custom', kind: 'code' },
    ]);
  });

  it('ignores blank entries and repeated scopes', (): void => {
    expect(permissionsForScope('  openid   openid offline_access ')).toEqual([
      { kind: 'text', text: english.interaction.scopeUuid },
      { kind: 'text', text: english.interaction.scopeOffline },
    ]);
    expect(permissionsForScope('')).toEqual([]);
  });
});

describe('user-facing copy', (): void => {
  it('avoids em dashes', (): void => {
    expect(JSON.stringify(english)).not.toContain('—');
  });

  it('uses only straight quotes', (): void => {
    expect(JSON.stringify(english)).not.toMatch(/[‘-‟«»‹›]/u);
  });
});
