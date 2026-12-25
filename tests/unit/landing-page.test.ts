import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { parseAppRegistrationInput } from '../../src/api/app-registration.js';
import { avatarLookupScript } from '../../src/api/avatar-lookup-asset.js';
import { DEMO_PLAYER } from '../../src/api/demo-players.js';
import { escapeHtml } from '../../src/api/html.js';
import { landingStyles } from '../../src/api/landing-assets.js';
import { renderLandingPage } from '../../src/api/landing-page.js';
import { english } from '../../src/locales/en.js';
import { CONFIRMATION_CODE_LENGTH } from '../../src/verification/code.js';

const landing = renderLandingPage({ showDocumentation: true });

/** Everything a visitor sees, without markup and with single spaces. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&#039;', "'")
    .replace(/\s+/gu, ' ');
}

function section(headingId: string): string {
  const start = landing.indexOf(`aria-labelledby="${headingId}"`);
  expect(start, headingId).toBeGreaterThan(-1);
  return landing.slice(start, landing.indexOf('</section>', start));
}

describe('landing hero', (): void => {
  it('shows the kick message the server really sends, with squares instead of the code', (): void => {
    const kick = /<div class="demo-body demo-kick">[\s\S]*?<\/div>/u.exec(landing)?.[0] ?? '';
    const [enterCode, signingIn] = english.minecraft
      .successWithCode(english.landing.demo.appName, '|', 'craftlogin.com')
      .split('\n');

    expect(kick).toContain(
      `<p>${(enterCode ?? '').replace('|', '<span class="kick-code"></span>')}</p>`,
    );
    expect(kick).toContain(`<p>${escapeHtml(signingIn ?? '')}</p>`);
    expect(textOf(kick)).toContain(
      'Enter code on craftlogin.com to finish. Signing in to &quot;Your site&quot;.',
    );
    // The demo shows a name that the console would accept.
    expect(() =>
      parseAppRegistrationInput(
        {
          clientType: 'public',
          name: english.landing.demo.appName,
          redirectUris: ['https://your-site.example/'],
        },
        'developer',
      ),
    ).not.toThrow();
    // One 0.75em square and a 0.25em gap for each character, without the last gap.
    expect(landingStyles).toMatch(
      new RegExp(
        `\\.kick-code \\{[^}]*width: ${(CONFIRMATION_CODE_LENGTH - 0.25).toString()}em;`,
        'u',
      ),
    );
  });

  it('keeps green for the verified player and out of the kick message', (): void => {
    expect(landingStyles).toMatch(/\.player-verified \{[^}]*var\(--accent\)/u);
    for (const rule of landingStyles.matchAll(
      /\.(?:demo-kick|kick-code|demo-muted)[^{]*\{[^}]*\}/gu,
    )) {
      expect(rule[0]).not.toContain('--accent');
    }
  });

  it('describes the hidden windows in the text beside them', (): void => {
    const visible = landing.replace(
      /<div class="demo-window"[\s\S]*?<div class="handoff-copy">/gu,
      '',
    );
    expect(visible).toContain('The server kicks them with a code');
    expect(visible).not.toContain('Connection Lost');
  });

  it('says who can sign in and who cannot', (): void => {
    expect(landing).toContain(
      'Works for every player who owns Minecraft: Java Edition. Bedrock-only and cracked accounts cannot sign in.',
    );
  });

  it('avoids protocol jargon before the technical part', (): void => {
    const hero = textOf(section('hero-heading'));
    for (const word of ['OAuth', 'OpenID', 'OIDC', 'PKCE', 'client ID', 'redirect']) {
      expect(hero, word).not.toContain(word);
    }
  });
});

describe('landing sections', (): void => {
  it('contrasts a typed name with a proven one', (): void => {
    const proof = section('proof-heading');
    expect(proof).toContain('Anyone can type a name. Only its owner can prove it.');
    const [typed = '', proven = ''] = proof.split('<div class="proof-side">').slice(1);

    expect(typed).toContain('With a nickname field');
    expect(typed).toContain('Could be anyone');
    // The typed name has no known face and no sign of a check.
    expect(typed).not.toContain('<img');
    expect(typed).not.toContain('player-verified');
    expect(proven).toContain('With CraftLogin');
    expect(proven).toContain(`/api/avatars/${DEMO_PLAYER.uuid}/face`);
    expect(proven).toContain('player-verified');
  });

  it('promises no delivery that CraftLogin does not do', (): void => {
    const text = textOf(landing);
    expect(text).toContain('so your rank plugin can deliver to the right player');
    expect(text).not.toMatch(/automatic|Delivered/iu);
  });

  it('shows the picture claim as the image behind its address', (): void => {
    const claims = section('claims-heading');
    const pictureRow = claims.split('<div class="payload-row">').at(-1) ?? '';

    expect(textOf(pictureRow).replaceAll(' ', '')).toContain(
      `https://craftlogin.com/avatar/${DEMO_PLAYER.uuid}`,
    );
    expect(pictureRow).toContain(`src="/avatar/${DEMO_PLAYER.uuid}"`);
    expect(claims.match(/<img/gu)).toHaveLength(1);
    // The player column is gone, so no other view of the player appears here.
    expect(claims).not.toContain('/api/avatars/');
  });

  it('tells a new developer that the console is open to everyone', (): void => {
    const start = section('get-started-heading');
    expect(start).toContain('Open to everyone and free. No approval needed.');
    expect(start.match(/<li>/gu)).toHaveLength(3);
    expect(start).toContain('href="/developers"');
    expect(start).toContain('href="/docs/"');
  });

  it('folds the prompt away but keeps the copy button and the public anchor', (): void => {
    const start = section('get-started-heading');
    const [before = '', details = ''] = start.split('<details>');

    // llms.txt links to this anchor.
    expect(before).toContain('id="implement-with-ai"');
    expect(before).toContain('data-copy-target="#craftlogin-agent-prompt"');
    expect(details).toContain('<pre id="craftlogin-agent-prompt"');
    expect(details).not.toContain('data-copy-target');
    // The prompt has no height limit, so a phone never scrolls inside the page.
    expect(landingStyles).not.toMatch(/\.agent [^{]*\{[^}]*(?:max-height|overflow)/u);
  });

  it('names one primary action in each part that has any', (): void => {
    for (const heading of ['hero-heading', 'get-started-heading']) {
      const links = section(heading).match(/<a class="button[^"]*"/gu) ?? [];
      expect(links, heading).toEqual(['<a class="button"', '<a class="button button-secondary"']);
    }
  });
});

describe('landing avatar lookup', (): void => {
  class Node {
    public readonly dataset: Record<string, string> = {};
    public readonly fields = new Map<string, Node>();
    public card: { hidden: boolean } | undefined;
    public placeholder = '';
    public src = '';
    public textContent = '';
    public value = '';
    private readonly listeners = new Map<string, (event: { preventDefault: () => void }) => void>();

    public addEventListener(type: string, listener: () => void): void {
      this.listeners.set(type, listener);
    }

    public closest(): { hidden: boolean } | null {
      return this.card ?? null;
    }

    public dispatch(type: string): void {
      this.listeners.get(type)?.({ preventDefault: (): void => undefined });
    }

    public querySelector(selector: string): Node | null {
      return this.fields.get(selector) ?? null;
    }
  }

  function openLookup(): {
    readonly caption: Node;
    readonly images: readonly Node[];
    readonly search: (player: string) => void;
  } {
    const [form, input, caption] = [new Node(), new Node(), new Node()];
    input.placeholder = 'Dastcz';
    Object.assign(caption.dataset, {
      captionTemplate: 'Showcase skin by {player}.',
      emptyMessage: 'Nothing found.',
    });
    form.fields.set('input[name="player"]', input);
    form.fields.set('[data-avatar-caption]', caption);
    const images = ['face', 'wings'].map((view): Node => {
      const image = new Node();
      image.card = { hidden: false };
      image.dataset['avatarView'] = view;
      return image;
    });
    runInNewContext(avatarLookupScript, {
      HTMLElement: Node,
      HTMLFormElement: Node,
      HTMLImageElement: Node,
      HTMLInputElement: Node,
      document: {
        querySelector: (): Node => form,
        querySelectorAll: (): readonly Node[] => images,
      },
    });
    return {
      caption,
      images,
      search: (player: string): void => {
        input.value = player;
        form.dispatch('submit');
      },
    };
  }

  it('loads every view of the entered player and escapes the name', (): void => {
    const { caption, images, search } = openLookup();
    search(' a/b ');
    expect(images.map((image): string => image.src)).toEqual([
      '/api/avatars/a%2Fb/face',
      '/api/avatars/a%2Fb/wings',
    ]);
    images[0]?.dispatch('load');
    expect(caption.textContent).toBe('Showcase skin by a/b.');
  });

  it('hides a view that is missing and says when nothing could be rendered', (): void => {
    const { caption, images, search } = openLookup();
    search('Unknown');
    images[1]?.dispatch('error');
    expect(images.map((image): boolean | undefined => image.card?.hidden)).toEqual([false, true]);
    expect(caption.textContent).toBe('Showcase skin by Unknown.');

    images[0]?.dispatch('error');
    expect(caption.textContent).toBe('Nothing found.');

    search('');
    images[0]?.dispatch('load');
    expect(images[0]?.src).toBe('/api/avatars/Dastcz/face');
    expect(images[0]?.card?.hidden).toBe(false);
    expect(caption.textContent).toBe('Showcase skin by Dastcz.');
  });
});
