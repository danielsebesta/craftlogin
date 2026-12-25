import type { ManagedApp } from '../../developers/app-management.js';
import type { DeveloperRole } from '../../developers/developer-repository.js';
import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';
import { renderPageDocument } from '../ui/document.js';
import { renderIcon } from '../ui/icons.js';
import { renderSideNav, type SideNavGroup, type SideNavItem } from '../ui/side-nav.js';
import { renderApplicationTile } from './app-view.js';
import { csrfField, renderFace } from './markup.js';
import {
  ALL_APPLICATIONS_PATH,
  applicationPath,
  APPLICATIONS_PATH,
  DEVELOPERS_PATH,
  REVIEWS_PATH,
  SESSIONS_PATH,
} from './paths.js';

export interface ConsoleViewer {
  readonly csrfToken: string;
  /** Applications waiting for a review. Set for administrators only. */
  readonly pendingReviews?: number;
  readonly role: DeveloperRole;
  readonly username: string;
  readonly uuid: string;
}

export type ConsoleSection =
  'all-applications' | 'applications' | 'developers' | 'reviews' | 'sessions';
export type ApplicationSection = 'general' | 'oauth2' | 'verification';

/** The sidebar shows either the console or, with `app`, the pages of one application. */
export type ConsoleLocation =
  | { readonly section: ConsoleSection }
  | { readonly app: ManagedApp; readonly section: ApplicationSection };

export interface ConsolePage {
  readonly content: string;
  /** Loads the script behind `renderCopyButton`. */
  readonly copyButtons?: boolean;
  readonly location: ConsoleLocation;
  readonly title: string;
  readonly viewer: ConsoleViewer;
}

export function renderConsolePage(page: ConsolePage): string {
  const strings = english.developer.navigation;
  const app = 'app' in page.location ? page.location.app : undefined;
  const navigation =
    'app' in page.location
      ? applicationNavigation(page.location.app, page.location.section, page.viewer)
      : consoleNavigation(page.location.section, page.viewer);
  // The sidebar names the application on wide screens. The row it becomes on small ones cannot.
  const subject =
    app === undefined
      ? ''
      : `        <p class="console-subject">${renderApplicationTile(app, true)}<bdi>${escapeHtml(app.name)}</bdi></p>
`;
  return renderPageDocument({
    content: `${subject}        ${page.content}`,
    footer: [english.developer.footer],
    header: {
      brand: strings.brand,
      brandHref: '/',
      navigation: {
        items: [],
        label: strings.sessionLabel,
        trailing: renderIdentity(page.viewer),
      },
    },
    layout: 'wide',
    mainClass: 'console-content',
    ...(page.copyButtons === true ? { script: '/assets/copy-button.js' } : {}),
    sideNav: renderSideNav(strings.console, navigation),
    stylesheet: '/assets/developer.css',
    title: [page.title, ...(app === undefined ? [] : [app.name]), strings.brand].join(' · '),
  });
}

function renderIdentity(viewer: ConsoleViewer): string {
  const strings = english.developer.navigation;
  return `        <div class="console-identity">
          <span class="console-player">${renderFace(viewer.uuid)}<span class="visually-hidden">${escapeHtml(strings.signedInAs)}</span><span class="console-player-name" title="${escapeHtml(viewer.username)}">${escapeHtml(viewer.username)}</span></span>
          <form action="/developers/logout" method="post">
            ${csrfField(viewer)}
            <button class="button button-quiet" type="submit">${renderIcon('logout', 'button-icon')}${escapeHtml(strings.signOut)}</button>
          </form>
        </div>`;
}

function consoleNavigation(
  current: ConsoleSection,
  viewer: ConsoleViewer,
): readonly SideNavGroup[] {
  const strings = english.developer.navigation;
  const item = (section: ConsoleSection, href: string, label: string): SideNavItem => ({
    current: section === current,
    href,
    label,
  });
  const own: SideNavGroup = {
    items: [
      item('applications', APPLICATIONS_PATH, strings.applications),
      item('sessions', SESSIONS_PATH, strings.sessions),
      { href: '/docs/', label: strings.documentation },
    ],
  };
  if (viewer.role !== 'admin') {
    return [own];
  }
  return [
    own,
    {
      heading: strings.administration,
      items: [
        {
          ...item('reviews', REVIEWS_PATH, strings.reviews),
          ...(viewer.pendingReviews === undefined ? {} : { count: viewer.pendingReviews }),
        },
        item('all-applications', ALL_APPLICATIONS_PATH, strings.allApplications),
        item('developers', DEVELOPERS_PATH, strings.developers),
      ],
    },
  ];
}

function applicationNavigation(
  app: ManagedApp,
  current: ApplicationSection,
  viewer: ConsoleViewer,
): readonly SideNavGroup[] {
  const strings = english.developer.navigation;
  const own = app.ownerUuid === viewer.uuid;
  const item = (section: ApplicationSection, label: string): SideNavItem => ({
    current: section === current,
    href: applicationPath(app.id, section === 'general' ? undefined : section),
    label,
  });
  return [
    {
      items: [
        {
          back: true,
          // An administrator reaches someone else's application from the list of all of them.
          href: own ? APPLICATIONS_PATH : ALL_APPLICATIONS_PATH,
          label: own ? strings.applications : strings.allApplications,
        },
      ],
    },
    {
      heading: app.name,
      items: [
        item('general', strings.general),
        item('oauth2', strings.oauth2),
        item('verification', strings.verification),
      ],
      tile: renderApplicationTile(app, true),
    },
  ];
}
