import { escapeHtml } from '../html.js';
import { renderIcon, type IconName } from './icons.js';

export interface SideNavItem {
  /** Draws an arrow that points back, for the way out of a nested set of pages. */
  readonly back?: boolean;
  /** Shown after the label when above zero, for example open reviews. */
  readonly count?: number;
  readonly current?: boolean;
  readonly href: string;
  readonly icon?: IconName;
  readonly label: string;
}

export interface SideNavGroup {
  readonly heading?: string;
  readonly items: readonly SideNavItem[];
  /** Trusted markup for a small decorative tile before the heading. */
  readonly tile?: string;
}

/**
 * For pages whose header, sidebar and content are ruled off from each other. The links hang out
 * to the left, so their icons start at the edge of the wordmark above them.
 */
export const sideRailStyles = `
.page-header {
  border-bottom: 2px solid var(--line);
}

@media (min-width: 58.01rem) {
  .side-layout {
    grid-template-columns: 15.5rem minmax(0, 1fr);
    gap: 0;
    padding-block: 0;
  }

  .side-nav {
    top: 0;
    max-height: 100vh;
    padding: var(--s6) var(--s5) var(--s6) 0;
    margin-left: calc(-1 * var(--s3));
    overflow-y: auto;
    scrollbar-width: none;
  }

  .side-nav::-webkit-scrollbar {
    display: none;
  }

  .side-nav a:focus-visible {
    outline-offset: -2px;
  }

  .side-layout > main {
    padding: var(--s6) 0 var(--s8) var(--s7);
    border-left: 2px solid var(--line);
  }
}

.side-nav a[aria-current] .nav-icon {
  color: var(--accent);
}

/* The row of links has no room for icons on phones. Only the way back is an icon alone. */
@media (max-width: 40rem) {
  .side-nav .nav-icon:not(.side-nav-back) {
    display: none;
  }
}
`;

/**
 * Sidebar that turns into one scrollable row of links on small screens. Pass it to the page
 * document as `sideNav`: the layout around it is as high as the page, so the row can stick.
 */
export function renderSideNav(label: string, groups: readonly SideNavGroup[]): string {
  return `<nav class="side-nav" aria-label="${escapeHtml(label)}">
${groups.map(renderGroup).join('\n')}
      </nav>`;
}

function renderGroup(group: SideNavGroup, index: number): string {
  const headingId = `side-nav-group-${String(index + 1)}`;
  const heading =
    group.heading === undefined
      ? ''
      : `\n          <p class="side-nav-heading" id="${headingId}">${group.tile ?? ''}<bdi>${escapeHtml(group.heading)}</bdi></p>`;
  const labelledBy = group.heading === undefined ? '' : ` aria-labelledby="${headingId}"`;
  return `        <div class="side-nav-group">${heading}
          <ul${labelledBy}>
${group.items.map(renderItem).join('\n')}
          </ul>
        </div>`;
}

function renderItem(item: SideNavItem): string {
  const current = item.current === true ? ' aria-current="page"' : '';
  // Phones show only the arrow of the way back, so its label needs an element of its own.
  const label =
    item.back === true
      ? `${renderIcon('arrowRight', 'nav-icon side-nav-back')}<span class="side-nav-back-label">${escapeHtml(item.label)}</span>`
      : escapeHtml(item.label);
  const icon = item.icon === undefined ? '' : renderIcon(item.icon, 'nav-icon');
  const count =
    item.count === undefined || item.count === 0
      ? ''
      : `<span class="side-nav-count">${String(item.count)}</span>`;
  return `            <li><a href="${escapeHtml(item.href)}"${current}>${icon}${label}${count}</a></li>`;
}
