import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { docsScrollspyScript } from '../../src/api/docs-scrollspy-asset.js';
import { copyButtonScript } from '../../src/api/copy-button-asset.js';
import { renderAppTile } from '../../src/api/ui/app-tile.js';
import { uiBaseStyles } from '../../src/api/ui/base.js';
import { uiControlStyles } from '../../src/api/ui/controls.js';
import { renderCopyButton } from '../../src/api/ui/copy-button.js';
import { renderPageDocument } from '../../src/api/ui/document.js';
import { renderIcon } from '../../src/api/ui/icons.js';
import { renderRowMeta } from '../../src/api/ui/row-meta.js';
import { renderSideNav } from '../../src/api/ui/side-nav.js';
import { siteHeader } from '../../src/api/ui/site-chrome.js';
import { renderTitleRow } from '../../src/api/ui/title-row.js';
import { uiTokenStyles } from '../../src/api/ui/tokens.js';
import { english } from '../../src/locales/en.js';

/** The few DOM features the page scripts use. */
class FakeElement {
  public readonly attributes = new Map<string, string>();
  public readonly dataset: Record<string, string> = {};
  public readonly children = new Map<string, FakeElement>();
  public className = '';
  public details: FakeElement | null = null;
  public hash = '';
  public hidden = false;
  public rect = { left: 0, top: 0, width: 0 };
  public scrollLeft = 0;
  public textContent = '';
  private readonly listeners: (() => void)[] = [];

  public addEventListener(_type: string, listener: () => void): void {
    this.listeners.push(listener);
  }

  public click(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public getBoundingClientRect(): { left: number; top: number; width: number } {
    return this.rect;
  }

  /** The page looks upwards only for the <details> that may hide the text. */
  public closest(): FakeElement | null {
    return this.details;
  }

  public querySelector(selector: string): FakeElement | null {
    return this.children.get(selector) ?? null;
  }

  public removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  public replaceChildren(text: string): void {
    this.textContent = text;
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  public toggleAttribute(name: string, force: boolean): void {
    if (force) {
      this.attributes.set(name, '');
    } else {
      this.attributes.delete(name);
    }
  }
}

interface FakeCopyButton {
  readonly button: FakeElement;
  readonly done: FakeElement;
  readonly idle: FakeElement;
  readonly label: FakeElement;
  readonly target: FakeElement;
}

function createCopyButton(id: string, text: string): FakeCopyButton {
  const button = new FakeElement();
  const [done, idle, label, target] = [
    new FakeElement(),
    new FakeElement(),
    new FakeElement(),
    new FakeElement(),
  ];
  button.hidden = true;
  Object.assign(button.dataset, {
    copiedLabel: 'Copied',
    copyLabel: 'Copy',
    copyTarget: id,
    failedLabel: 'Failed',
    failedMessage: 'Blocked',
  });
  button.children.set('[data-copy-text]', label);
  button.children.set('[data-copy-idle]', idle);
  button.children.set('[data-copy-done]', done);
  done.attributes.set('hidden', '');
  label.textContent = 'Copy';
  target.textContent = text;
  return { button, done, idle, label, target };
}

function runCopyScript(
  buttons: readonly FakeCopyButton[],
  clipboard: { readonly writeText: (text: string) => Promise<void> } | undefined,
): { readonly announcer: () => string; readonly selected: FakeElement[] } {
  const appended: FakeElement[] = [];
  const selected: FakeElement[] = [];
  runInNewContext(copyButtonScript, {
    HTMLButtonElement: FakeElement,
    document: {
      body: { append: (element: FakeElement): unknown => appended.push(element) },
      createElement: (): FakeElement => new FakeElement(),
      querySelector: (id: string): FakeElement | null =>
        buttons.find((entry) => entry.button.dataset['copyTarget'] === id)?.target ?? null,
      querySelectorAll: (): FakeElement[] => buttons.map((entry) => entry.button),
    },
    navigator: { clipboard },
    window: {
      clearTimeout: (timer: NodeJS.Timeout | undefined): void => {
        clearTimeout(timer);
      },
      getSelection: (): unknown => ({
        selectAllChildren: (element: FakeElement): unknown => selected.push(element),
      }),
      setTimeout: (callback: () => void, delay: number): NodeJS.Timeout =>
        setTimeout(callback, delay),
    },
  });
  return { announcer: (): string => appended[0]?.textContent ?? '', selected };
}

describe('copy button', (): void => {
  beforeEach((): void => {
    vi.useFakeTimers();
  });

  afterEach((): void => {
    vi.useRealTimers();
  });

  it('ships hidden with both icons, a label, and an accessible subject', (): void => {
    const html = renderCopyButton({ subject: 'client <ID>', target: '#client-id' });

    expect(html).toContain('data-copy-target="#client-id"');
    expect(html).toMatch(/^<button type="button" [^>]* hidden>/u);
    expect(html).toContain(`<span data-copy-idle>${renderIcon('copy', 'button-icon')}</span>`);
    expect(html).toContain(
      `<span data-copy-done hidden>${renderIcon('check', 'button-icon')}</span>`,
    );
    expect(html).toContain('<span data-copy-text>Copy</span>');
    expect(html).toContain('<span class="visually-hidden"> client &lt;ID&gt;</span>');
    expect(renderCopyButton({ label: 'Copy prompt', target: '#prompt' })).toContain(
      '<span data-copy-text>Copy prompt</span></span></button>',
    );
  });

  it('reserves the width of its longest state', (): void => {
    expect(uiControlStyles).toContain(
      'content: attr(data-copy-label) "\\A" attr(data-copied-label) "\\A" attr(data-failed-label);',
    );
  });

  it('copies the target of every button and resets after two seconds', async (): Promise<void> => {
    const first = createCopyButton('#first', 'first text');
    const second = createCopyButton('#second', 'second text');
    const written: string[] = [];
    const page = runCopyScript([first, second], {
      writeText: (text): Promise<void> => {
        written.push(text);
        return Promise.resolve();
      },
    });
    expect([first.button.hidden, second.button.hidden]).toEqual([false, false]);

    second.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toEqual(['second text']);
    expect(second.label.textContent).toBe('Copied');
    expect(second.idle.attributes.has('hidden')).toBe(true);
    expect(second.done.attributes.has('hidden')).toBe(false);
    expect(page.announcer()).toBe('Copied');
    expect(first.label.textContent).toBe('Copy');

    // A second click starts the two seconds again.
    await vi.advanceTimersByTimeAsync(1500);
    second.button.click();
    await vi.advanceTimersByTimeAsync(1500);
    expect(second.label.textContent).toBe('Copied');
    await vi.advanceTimersByTimeAsync(500);
    expect(second.label.textContent).toBe('Copy');
    expect(second.idle.attributes.has('hidden')).toBe(false);
    expect(second.done.attributes.has('hidden')).toBe(true);
    expect(page.announcer()).toBe('');
  });

  it('selects the text and says so when the browser refuses the clipboard', async (): Promise<void> => {
    const entry = createCopyButton('#secret', 'text');
    const details = new FakeElement();
    entry.target.details = details;
    const page = runCopyScript([entry], {
      writeText: (): Promise<void> => Promise.reject(new Error('denied')),
    });

    entry.button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(entry.label.textContent).toBe('Failed');
    expect(entry.done.attributes.has('hidden')).toBe(true);
    expect(page.selected).toEqual([entry.target]);
    expect(details.attributes.has('open')).toBe(true);
    expect(page.announcer()).toBe('Blocked');
  });

  it('stays hidden when the browser has no clipboard', (): void => {
    const entry = createCopyButton('#secret', 'text');
    runCopyScript([entry], undefined);
    expect(entry.button.hidden).toBe(true);
  });
});

describe('page primitives', (): void => {
  it('renders a title row with an optional action', (): void => {
    const plain = renderTitleRow({ heading: 'A & B', lead: 'One line.' });
    expect(plain).toContain('<h1>A &amp; B</h1>');
    expect(plain).toContain('<p class="lead">One line.</p>');
    expect(plain).not.toContain('<a');
    expect(
      renderTitleRow({
        action: '<a class="button" href="/new">New</a>',
        heading: 'A',
        lead: 'B',
      }),
    ).toMatch(/<\/div>\s*<a class="button" href="\/new">New<\/a>\s*<\/header>/u);
  });

  it('falls back to a monogram for an application without an icon', (): void => {
    expect(renderAppTile({ name: 'maps & More' })).toBe(
      '<span class="app-tile app-tile-monogram" aria-hidden="true">M</span>',
    );
    // Leading punctuation says nothing about an application, but it beats an empty tile.
    expect(renderAppTile({ name: '"7 Days"' })).toContain('>7</span>');
    expect(renderAppTile({ name: ' <>' })).toContain('>&lt;</span>');
    expect(renderAppTile({ iconUrl: '/icon?v=1&x=2', name: 'Maps', small: true })).toBe(
      '<img class="app-tile app-tile-small" src="/icon?v=1&amp;x=2" alt="" width="32" height="32" decoding="async">',
    );
  });

  it('labels navigation groups, marks the current page, and shows only open counts', (): void => {
    const html = renderSideNav('Console', [
      { items: [{ current: true, href: '/developers', icon: 'code', label: 'Applications' }] },
      {
        heading: 'Administration',
        items: [
          { count: 3, href: '/reviews', label: 'Review queue' },
          { count: 0, href: '/apps', label: 'All applications' },
        ],
      },
    ]);
    expect(html).toContain('<nav class="side-nav" aria-label="Console">');
    expect(html).toContain('<a href="/developers" aria-current="page"><svg');
    expect(html).toContain('<ul aria-labelledby="side-nav-group-2">');
    expect(html).toContain('id="side-nav-group-2"><bdi>Administration</bdi></p>');
    expect(html).toContain('Review queue<span class="side-nav-count">3</span></a>');
    expect(html).toContain('<a href="/apps">All applications</a>');
  });

  it('names the one thing a nested set of pages belongs to and the way back', (): void => {
    const html = renderSideNav('Console', [
      { items: [{ back: true, href: '/developers', label: 'All applications' }] },
      {
        heading: 'Maps <b>',
        items: [{ current: true, href: '/app', label: 'General' }],
        tile: renderAppTile({ name: 'Maps', small: true }),
      },
    ]);
    expect(html).toContain('nav-icon side-nav-back');
    expect(html).toContain(
      'id="side-nav-group-2"><span class="app-tile app-tile-small app-tile-monogram" aria-hidden="true">M</span><bdi>Maps &lt;b&gt;</bdi></p>',
    );
    // The row on small screens hides both kinds of heading.
    const row = uiControlStyles.slice(uiControlStyles.indexOf('@media (max-width: 58rem)'));
    expect(row).toMatch(
      /\.side-nav-heading,\s*\.side-nav-heading:has\(\.app-tile\) \{\s*display: none;/u,
    );
    // A browser leaves a link that is partly visible where it is, also when it gets the focus.
    expect(row).toMatch(
      /\.side-nav-group:has\(\.side-nav-back\) \{\s*position: sticky;\s*left: 0;/u,
    );
    // On phones the arrow stands alone, and its label stays readable for assistive technology.
    expect(html).toContain('<span class="side-nav-back-label">All applications</span></a>');
    expect(uiControlStyles).toMatch(
      /@media \(max-width: 30rem\) \{\s*\.side-nav-back-label \{[^}]*clip-path: inset\(50%\);/u,
    );
  });

  it('puts the sidebar before the main content, where the skip link passes it', (): void => {
    const sideNav = renderSideNav('Console', [{ items: [{ href: '/a', label: 'A' }] }]);
    const html = renderPageDocument({
      content: '<h1>Page</h1>',
      header: { brand: 'CraftLogin' },
      mainClass: 'reading',
      sideNav,
      stylesheet: '/assets/docs.css',
      title: 'Page',
    });
    expect(html).toMatch(
      /<div class="container side-layout">\s*<nav class="side-nav"[\s\S]*<\/nav>\s*<main id="main" class="reading">\s*<h1>Page<\/h1>\s*<\/main>\s*<\/div>/u,
    );
    // What the skip link or a section link reaches must not end up under the sticky row.
    expect(uiControlStyles).toMatch(/html:has\(\.side-nav\) \{\s*scroll-padding-top:/u);
  });

  it('separates the parts of a row without a stray dot at a line end', (): void => {
    const html = renderRowMeta(['OtherPlayer', '<code>cl_a</code>']);
    expect(html).toBe(
      '<p class="row-list-meta row-list-parts"><span>OtherPlayer</span><span><code>cl_a</code></span></p>',
    );
    // The dot is drawn before each part and cut off at the start of a line.
    expect(uiControlStyles).toMatch(
      /\.row-list-parts \{[^}]*margin-left: calc\(-1 \* var\(--dot-width\)\);\s*clip-path: inset\(0 0 0 var\(--dot-width\)\);/u,
    );
    expect(uiControlStyles).toMatch(/\.row-list-parts > span::before \{[^}]*\/ "";/u);
    expect(uiBaseStyles).toMatch(/time \{\s*white-space: nowrap;/u);
  });

  it('keeps the shape of the verified badge in forced colors', (): void => {
    const forced = [
      ...uiControlStyles.matchAll(/@media \(forced-colors: active\) \{[\s\S]*?\n\}/gu),
    ].find(([block]): boolean => block.includes('.verification-badge-dot'))?.[0];
    // The clip that draws the badge would cut a border or an outline away.
    expect(forced).toContain('clip-path: none;');
    expect(forced).toContain('border: 1px solid CanvasText;');
    expect(forced).toContain('color: CanvasText;');
    // The verified state sets its own colors, so it has to be named as well.
    expect(forced).toContain('.verification-badge-verified .verification-badge-dot');
  });
});

describe('color tokens', (): void => {
  // OKLCH to linear sRGB luminance, https://bottosson.github.io/posts/oklab/.
  function luminance(token: string): number {
    const match = new RegExp(`--${token}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\);`, 'u').exec(
      uiTokenStyles,
    );
    const [lightness = NaN, chroma = NaN, hue = NaN] = (match ?? []).slice(1).map(Number);
    const a = chroma * Math.cos((hue * Math.PI) / 180);
    const b = chroma * Math.sin((hue * Math.PI) / 180);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const channels = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((channel): number => Math.min(1, Math.max(0, channel)));
    const [red = NaN, green = NaN, blue = NaN] = channels;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrast(first: string, second: string): number {
    const [light = NaN, dark = NaN] = [luminance(first), luminance(second)].sort(
      (left, right): number => right - left,
    );
    return (light + 0.05) / (dark + 0.05);
  }

  it('draws placeholders in the muted text color', (): void => {
    expect(uiControlStyles).toMatch(
      /::placeholder \{\s*color: var\(--muted\);\s*opacity: 1;\s*\}/u,
    );
  });

  it('separates panels from the page and keeps text and control edges readable', (): void => {
    expect(contrast('surface', 'bg')).toBeGreaterThan(1.1);
    expect(contrast('line', 'surface')).toBeGreaterThan(1.6);
    for (const background of ['bg', 'surface']) {
      for (const text of ['text', 'muted', 'accent', 'danger', 'danger-strong']) {
        expect(contrast(text, background), `${text} on ${background}`).toBeGreaterThan(4.5);
      }
      expect(contrast('line-strong', background)).toBeGreaterThan(3);
    }
    // The marked values in code and the monograms sit on the line color.
    expect(contrast('text', 'line')).toBeGreaterThan(4.5);
  });
});

describe('site header', (): void => {
  const page = (current: '/' | '/docs/'): string =>
    renderPageDocument({
      content: '',
      header: siteHeader(current),
      mainClass: 'container',
      stylesheet: '/assets/landing.css',
      title: 'Page',
    });

  it('draws text links with one button for the Console and marks the current page', (): void => {
    const nav = /<nav class="page-nav"[\s\S]*?<\/nav>/u.exec(page('/docs/'))?.[0] ?? '';
    expect(nav.match(/class="page-nav-link"/gu)).toHaveLength(3);
    expect(nav.match(/class="button button-secondary"/gu)).toHaveLength(1);
    expect(nav).toContain(
      `<a class="button button-secondary" href="/developers">${renderIcon('briefcase', 'nav-icon')}${english.landing.navigation.developers}</a>`,
    );
    expect(nav).toContain('href="/docs/" aria-current="page"');
    expect(page('/')).not.toContain('aria-current');
  });

  it('collapses only a navigation that has a toggle to open it again', (): void => {
    expect(page('/')).toContain('id="site-nav-toggle"');
    const collapsed = /@media \(max-width: 48rem\) \{[\s\S]*?\n\}/u.exec(uiBaseStyles)?.[0] ?? '';
    expect(collapsed).toContain('.site-nav-toggle ~ .page-nav {\n    display: none;');
    expect(collapsed).not.toMatch(/^ {2}\.page-nav \{/mu);
  });
});

describe('docs section links', (): void => {
  function runScrollspy(
    sectionTops: readonly number[],
    page: { readonly scrollY: number },
  ): {
    readonly links: readonly FakeElement[];
    readonly nav: FakeElement;
    readonly pageScroll: Mock;
  } {
    const nav = new FakeElement();
    nav.rect = { left: 0, top: 0, width: 300 };
    const links = sectionTops.map((_top, index): FakeElement => {
      const link = new FakeElement();
      link.hash = `#s${String(index)}`;
      link.rect = { left: index * 200, top: 0, width: 200 };
      return link;
    });
    const sections = new Map(
      sectionTops.map((top, index) => {
        const section = Object.assign(new FakeElement(), { id: `s${String(index)}` });
        section.rect = { left: 0, top, width: 0 };
        return [section.id, section];
      }),
    );
    const pageScroll = vi.fn();
    runInNewContext(docsScrollspyScript, {
      HTMLAnchorElement: FakeElement,
      HTMLElement: FakeElement,
      addEventListener: (): void => undefined,
      document: {
        documentElement: { scrollHeight: 2000 },
        getElementById: (id: string): FakeElement | null => sections.get(id) ?? null,
        querySelector: (): FakeElement =>
          Object.assign(nav, { querySelectorAll: (): FakeElement[] => links }),
      },
      window: { innerHeight: 1000, scrollBy: pageScroll, scrollTo: pageScroll, ...page },
    });
    return { links, nav, pageScroll };
  }

  it('marks the section at the reading line and moves only the row of links', (): void => {
    const { links, nav, pageScroll } = runScrollspy([-500, 100, 800], { scrollY: 500 });
    expect(links.map((link) => link.attributes.get('aria-current'))).toEqual([
      undefined,
      'location',
      undefined,
    ]);
    // The link spans 200 to 400 in a row 300 wide, so its middle moves to the middle.
    expect(nav.scrollLeft).toBe(150);
    expect(pageScroll).not.toHaveBeenCalled();
    expect(docsScrollspyScript).not.toContain('scrollIntoView(');
  });

  it('marks a last section that is too short to reach the reading line', (): void => {
    const { links } = runScrollspy([-900, -500, 600], { scrollY: 1000 });
    expect(links[2]?.attributes.get('aria-current')).toBe('location');
  });

  it('keeps the current link as wide as before', (): void => {
    for (const [rule] of uiControlStyles.matchAll(
      /\.side-nav a\[aria-current\](?:::before)? \{[^}]*\}/gu,
    )) {
      expect(rule).not.toContain('font-weight');
    }
    expect(uiControlStyles).toMatch(/\.side-nav a:focus-visible \{\s*outline-offset: -2px;/u);
  });
});
