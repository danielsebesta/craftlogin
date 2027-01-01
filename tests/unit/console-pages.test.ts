import { describe, expect, it } from 'vitest';

import {
  renderAllApplicationsPage,
  renderReviewQueuePage,
} from '../../src/api/console/admin-app-pages.js';
import { renderApplicationsPage } from '../../src/api/console/applications-page.js';
import {
  renderDeleteApplicationPage,
  renderRemoveVerificationPage,
} from '../../src/api/console/confirm-pages.js';
import { renderGeneralPage } from '../../src/api/console/general-page.js';
import { renderOAuth2Page } from '../../src/api/console/oauth2-page.js';
import type { ConsoleViewer } from '../../src/api/console/shell.js';
import { renderVerificationPage } from '../../src/api/console/verification-page.js';
import { developerStyles } from '../../src/api/developer-assets.js';
import type { ManagedApp } from '../../src/developers/app-management.js';
import { english } from '../../src/locales/en.js';

const uuid = '123e4567-e89b-42d3-a456-426614174000';
// Without isolation the direction of the page moves the brackets to the other end.
const name = 'متجر الخرائط (VIP)!';
const note = 'שלום hello (test)!';

const app: ManagedApp = {
  clientId: 'cl_fixture_maps',
  clientType: 'confidential',
  createdAt: '2026-01-02T03:04:05.000Z',
  id: '123e4567-e89b-42d3-a456-426614174001',
  name,
  ownerUuid: uuid,
  redirectUris: [
    'https://staging.forum.example.org/auth/craftlogin/callback?tenant=1&mode=test',
    'https://forum.example.org',
  ],
  revision: 0,
  skinVerificationEnabled: false,
  verification: 'requested',
  verificationNote: note,
  verificationRequestedAt: '2026-02-05T03:04:05.000Z',
};
const viewer: ConsoleViewer = {
  csrfToken: 'csrf-token',
  pendingReviews: 1,
  role: 'admin',
  username: 'Dastcz',
  uuid,
};
const playerNames = new Map([[uuid, 'Dastcz']]);

const pages: Readonly<Record<string, string>> = {
  'all applications': renderAllApplicationsPage({
    apps: { items: [app], page: 1, pageCount: 1, total: 1 },
    playerNames,
    query: '',
    viewer,
  }),
  applications: renderApplicationsPage({ apps: [app], viewer }),
  delete: renderDeleteApplicationPage(app, viewer),
  general: renderGeneralPage({ app, viewer }),
  oauth2: renderOAuth2Page({ app, viewer }),
  'remove verification': renderRemoveVerificationPage(app, viewer, 'Dastcz'),
  'review queue': renderReviewQueuePage({
    pending: { apps: [app], total: 1 },
    playerNames,
    viewer,
  }),
  verification: renderVerificationPage({ app, viewer }),
};

describe('text from developers in the console', (): void => {
  it('keeps its own direction, so a reviewer sees what players see', (): void => {
    for (const [page, html] of Object.entries(pages)) {
      const body = html.slice(html.indexOf('<body'));
      const isolated = [...body.matchAll(/<bdi(?: class="[^"]+")?>([^<]*)<\/bdi>/gu)].map(
        ([, text]): string => text ?? '',
      );
      for (const text of [name, note]) {
        expect(isolated.filter((value): boolean => value === text).length, page).toBe(
          body.split(text).length - 1,
        );
      }
      expect(isolated, page).toContain(name);
    }
    expect(pages['verification']).toContain(`<bdi>${note}</bdi>`);
  });
});

describe('redirect URIs under review', (): void => {
  it('offers line breaks in the path and none in the host', (): void => {
    expect(pages['review queue']).toContain(
      '<li><code>https://staging.forum.example.org/<wbr>auth/<wbr>craftlogin/<wbr>callback?<wbr>tenant=1&amp;<wbr>mode=test</code></li>',
    );
    expect(pages['review queue']).toContain('<li><code>https://forum.example.org</code></li>');
  });

  it('indents wrapped lines, so each address starts further left than its rest', (): void => {
    expect(developerStyles).toMatch(
      /\.console-uris li \{\s*padding-left: 1\.5em;\s*text-indent: -1\.5em;/u,
    );
  });
});

describe('facts with a button', (): void => {
  it('keeps the label on the first line when the button wraps under the value', (): void => {
    expect(developerStyles).toMatch(
      /\.summary-list > div:has\(\.button\) \{\s*align-items: baseline;/u,
    );
  });
});

describe('the verified badge', (): void => {
  it('has one name in the texts about applications', (): void => {
    const { app: appStrings, confirm, notices, review, reviews } = english.developer;
    for (const text of [
      appStrings.reviewLost.label,
      appStrings.reviewWarning.label,
      confirm.removeVerification.action,
      confirm.removeVerification.heading,
      notices['verification-revoked'],
      review.decisionLead,
      review.removeAction,
      review.status.verified,
      reviews.lead,
    ]) {
      expect(text.toLowerCase()).toContain('verified badge');
    }
    expect(JSON.stringify(english)).not.toMatch(/verified label|verification label/iu);
  });
});
