import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MAX_APPS_PER_DEVELOPER } from '../../src/api/app-registration.js';
import { DEMO_PLAYER, formatShowcaseCaption } from '../../src/api/demo-players.js';
import {
  ACCOUNT_OAUTH_COOKIE,
  CONSOLE_OAUTH_COOKIE,
  DEVELOPER_SESSION_COOKIE,
} from '../../src/api/developer-cookies.js';
import { docsStyles } from '../../src/api/docs-assets.js';
import { renderDocsPage } from '../../src/api/docs-page.js';
import { legalStyles } from '../../src/api/legal-assets.js';
import { renderLegalPage, type LegalPageKind } from '../../src/api/legal-page.js';
import { highlightCode } from '../../src/api/ui/code-highlight.js';
import { uiControlStyles } from '../../src/api/ui/controls.js';
import { renderLinkedText } from '../../src/api/ui/linked-text.js';
import { english } from '../../src/locales/en.js';
import { INTERACTION_TTL_SECONDS } from '../../src/oauth/constants.js';

const KINDS: readonly LegalPageKind[] = ['privacy', 'terms'];
const GUIDES = [
  'README.md',
  'docs/development.md',
  'docs/integrations/oidc.md',
  'llms.txt',
  'llms-full.txt',
] as const;

describe('legal pages', (): void => {
  it('renders the privacy policy with its data commitments', (): void => {
    const html = renderLegalPage('privacy');

    expect(html).toContain('<h1>Privacy policy</h1>');
    expect(html).toContain(english.legal.lastUpdated);
    expect(html).toContain('contact@craftlogin.com');
    expect(html).toContain('/assets/legal.css');
    // The claims a reader must be able to find without JavaScript.
    expect(html).toContain('Minecraft UUID');
    expect(html).toContain('one-way hashes');
    expect(html).toContain('Microsoft access or refresh tokens');
    expect(html).toContain('no analytics');
  });

  it('explains developer records, blocks and what outlives a deleted account', (): void => {
    const privacy = renderLegalPage('privacy');
    expect(privacy).toContain('Last updated: 25 December 2026');
    expect(privacy).toContain('a developer record, created at your first sign-in there');
    expect(privacy).toContain('the time of the block stays after you delete your account');
    expect(privacy).toContain(
      'Deleting it also deletes your developer record and the applications you created. Verified ones keep running without an owner.',
    );
    expect(privacy).not.toContain('allowlisted');
    // Every authorization is stored, also without a refresh token.
    // The sign-in cookies live as long as the sign-in request, so the text follows it.
    expect(INTERACTION_TTL_SECONDS).toBe(10 * 60);
    expect(privacy).toContain('__Secure-craftlogin_ms_* is a ten-minute transaction cookie');
    expect(privacy).toContain('expire after ten minutes at the latest');
    expect(privacy).toContain('also name your Minecraft UUID');
    expect(privacy).toContain('They stay in the logs after you delete your account.');
    expect(privacy).toContain('For every application you connect: its client ID');
    expect(privacy).toContain('The record of a connected application is deleted when it expires.');
    // Every cookie of a sign-in has to be listed.
    for (const cookie of [CONSOLE_OAUTH_COOKIE, ACCOUNT_OAUTH_COOKIE, DEVELOPER_SESSION_COOKIE]) {
      expect(privacy).toContain(cookie);
    }

    expect(renderLegalPage('terms')).toContain(
      'An administrator may block a developer account or remove an application',
    );
  });

  it('renders the terms with the acceptable use rules', (): void => {
    const html = renderLegalPage('terms');

    expect(html).toContain('<h1>Terms of service</h1>');
    expect(html).toContain('Impersonate Mojang or Microsoft');
    expect(html).toContain('Keep confidential client secrets on your server');
    expect(html).toContain('Minecraft EULA');
    expect(html).toContain('MIT License');
  });

  it('keeps heading levels ordered and section labels unique', (): void => {
    for (const kind of KINDS) {
      const html = renderLegalPage(kind);
      const strings = english.legal[kind];

      expect(html).toContain('<h1>');
      expect(html.indexOf('<h1>')).toBeLessThan(html.indexOf('<h2'));
      const ids = [...html.matchAll(new RegExp(`id="${kind}-section-(\\d+)"`, 'gu'))].map(
        (match): string => match[0],
      );
      expect(ids).toHaveLength(strings.sections.length);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(html).toContain(`aria-labelledby="${id.slice(4, -1)}"`);
      }
    }
  });

  it('links both legal pages from the shared footer and loads no scripts', (): void => {
    for (const kind of KINDS) {
      const html = renderLegalPage(kind);

      expect(html).toContain('class="footer-links"');
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/terms"');
      expect(html).not.toContain('<script');
      expect(html).toContain('lang="en"');
      expect(html).toContain('skip-link');
    }
  });

  it('keeps the legal stylesheet on the shared tokens', (): void => {
    expect(legalStyles).toContain('font-family: "CraftLogin Sans"');
    expect(legalStyles).toContain(':focus-visible');
    expect(legalStyles).toContain('.legal-page');
    expect(legalStyles).toContain('.footer-links');
    expect(legalStyles).not.toContain('box-shadow');
    expect(legalStyles).not.toMatch(/https?:\/\//u);
  });
});

describe('links inside legal text', (): void => {
  it('turns the contact address and the account page into real links', (): void => {
    const privacy = renderLegalPage('privacy');
    const terms = renderLegalPage('terms');
    const contact = '<a href="mailto:contact@craftlogin.com">contact@craftlogin.com</a>';

    expect(privacy.split(contact)).toHaveLength(4);
    expect(privacy.split('<a href="/account">account page</a>')).toHaveLength(4);
    expect(terms).toContain(`Questions about these terms: ${contact}.`);
    for (const kind of KINDS) {
      const [, content = ''] = renderLegalPage(kind).split('<article');
      // An unknown token would stay visible as {token}.
      expect(content).not.toMatch(/\{\w+\}/u);
    }
  });

  it('escapes the text and the links around a token', (): void => {
    const html = renderLinkedText('<b>{here}</b> & {unknown}', {
      here: { href: '/a?b=1&c="2"', label: '<i>page</i>' },
    });
    expect(html).toBe(
      '&lt;b&gt;<a href="/a?b=1&amp;c=&quot;2&quot;">&lt;i&gt;page&lt;/i&gt;</a>&lt;/b&gt; &amp; {unknown}',
    );
  });
});

describe('reading pages', (): void => {
  it('enlarges docs and legal text from tablets up without touching the shared scale', (): void => {
    for (const styles of [docsStyles, legalStyles]) {
      expect(styles).toMatch(
        /@media \(min-width: 48rem\) \{\s*\.reading \{\s*font-size: 1\.125rem;/u,
      );
      expect(styles).toContain('--t-base: 1rem;');
    }
    expect(renderDocsPage()).toContain('<main id="main" class="reading">');
    expect(renderLegalPage('terms')).toContain('class="legal-page reading"');
  });
});

describe('docs section links', (): void => {
  it('uses the words of the heading each link leads to', (): void => {
    const docs = renderDocsPage();
    const nav = /<nav class="side-nav"[\s\S]*?<\/nav>/u.exec(docs)?.[0] ?? '';
    const links = [...nav.matchAll(/<a href="#([a-z]+)">([^<]+)<\/a>/gu)];

    expect(links.map(([, id]): string => id ?? '')).toEqual(
      [...docs.matchAll(/<section class="docs-section" id="([a-z]+)"/gu)].map(
        ([, id]): string => id ?? '',
      ),
    );
    for (const [, id = '', label = ''] of links) {
      const heading = new RegExp(`id="${id}-heading">(?:<svg[\\s\\S]*?</svg>)?([^<]+)</h2>`, 'u');
      expect(heading.exec(docs)?.[1], id).toBe(label);
    }
  });
});

describe('docs quickstart', (): void => {
  const docs = renderDocsPage();

  it('says that anyone can create an application and links the Console', (): void => {
    expect(docs).toContain('Anyone can, and no approval is needed.');
    expect(docs).toContain('Sign in to the <a href="/developers">Developer Console</a>');
  });

  it('offers a copy button for the configuration and the authorization request', (): void => {
    for (const id of ['docs-configuration', 'docs-authorization-request']) {
      expect(docs).toContain(`data-copy-target="#${id}"`);
      expect(docs).toContain(`<code id="${id}">`);
    }
    expect(docs).toContain('<script src="/assets/copy-button.js" defer></script>');
  });

  it('marks what a reader has to replace and keeps the code itself neutral', (): void => {
    expect(docs).toContain('<span class="tok-placeholder">cl_replace_me</span>');
    expect(docs).toContain(
      '<span class="tok-placeholder">https://example.com/auth/craftlogin/callback</span>',
    );
    expect(docs).toContain(
      '<span class="tok-placeholder">https%3A%2F%2Fexample.com%2Fauth%2Fcraftlogin%2Fcallback</span>',
    );
    expect(docs).toContain('Replace the highlighted values with your own.');
    const placeholderRule = /\.tok-placeholder \{[\s\S]*?\}/u.exec(uiControlStyles)?.[0] ?? '';
    expect(placeholderRule).toContain('background');
    expect(placeholderRule).not.toContain('--danger');
  });
});

describe('demo player showcase', (): void => {
  it('uses a fixed canonical identity and formats the caption with the player name', (): void => {
    expect(DEMO_PLAYER.name).toBe('Dastcz');
    expect(DEMO_PLAYER.uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u,
    );
    expect(DEMO_PLAYER.hasCape).toBe(true);
    expect(formatShowcaseCaption('Showcase skin by {player}.', DEMO_PLAYER)).toBe(
      'Showcase skin by Dastcz.',
    );
  });
});

describe('public OIDC integration guidance', (): void => {
  it('ships one canonical guide and one simple landing-page prompt', async (): Promise<void> => {
    const canonical = await readFile(resolve(process.cwd(), 'docs/integrations/oidc.md'), 'utf8');

    expect(canonical).toContain('/.well-known/openid-configuration');
    expect(canonical).toContain('Authorization Code Flow');
    expect(canonical).toContain('PKCE S256');
    expect(canonical).toContain('`sub`');
    expect(canonical).toContain('Never key accounts');
    expect(canonical).toContain('Do not paste a client secret');

    const prompt = english.landing.aiPrompt.prompt;
    expect(prompt).toContain('https://craftlogin.com/llms-full.txt');
    expect(prompt).toContain('First inspect the existing framework');
    expect(prompt).toContain('Never ask me to paste a client secret');
    expect(prompt).toContain('Use a maintained OpenID Connect library');
    expect(prompt).toContain('stable account mapping by sub');
    expect(prompt).toContain('formatter, type checker, linter, and tests');
    expect(prompt).not.toContain('{{');
  });

  it('keeps both LLM entry points focused on relying-party integration', async (): Promise<void> => {
    const [concise, full] = await Promise.all([
      readFile(resolve(process.cwd(), 'llms.txt'), 'utf8'),
      readFile(resolve(process.cwd(), 'llms-full.txt'), 'utf8'),
    ]);

    expect(concise).toContain('Websites can add "Sign in with Minecraft"');
    expect(concise).toContain('https://craftlogin.com/#implement-with-ai');
    expect(full).toContain('not for contributors modifying CraftLogin itself');
    expect(full).toContain('## Review checklist');
    expect(full).not.toContain('## Implementation prompt');
    expect(full).not.toContain('/docs/integrations/ai');
    expect(full).not.toContain('CRAFTLOGIN_CLIENT_SECRET=replace');
  });

  it('gives container operators a command the runtime image can run', async (): Promise<void> => {
    const guide = await readFile(resolve(process.cwd(), 'docs/self-hosting.md'), 'utf8');
    const command = 'docker compose exec app /nodejs/bin/node dist/admin/grant-admin.js';
    expect(guide).toContain(command);
    // The build compiles src/ into dist/, and the image copies dist/ into its working directory.
    await expect(
      access(resolve(process.cwd(), 'src/admin/grant-admin.ts')),
    ).resolves.toBeUndefined();
    const dockerfile = await readFile(resolve(process.cwd(), 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('ENTRYPOINT ["/nodejs/bin/node"');
    expect(dockerfile).toContain('/app/dist ./dist');
  });

  it('states the registration rules the code enforces in every guide', async (): Promise<void> => {
    const limit = `up to ${MAX_APPS_PER_DEVELOPER.toString()} applications`;
    for (const file of GUIDES) {
      const guide = (await readFile(resolve(process.cwd(), file), 'utf8')).replace(/\s+/gu, ' ');
      expect(guide, file).toContain(limit);
      expect(guide, file).not.toContain('allowlist');
    }

    for (const file of [...GUIDES, 'docs/security-runbook.md', 'docs/self-hosting.md']) {
      const guide = await readFile(resolve(process.cwd(), file), 'utf8');
      expect(guide, file).not.toMatch(/verif\w+\s+label/iu);
    }

    const runbook = await readFile(resolve(process.cwd(), 'docs/security-runbook.md'), 'utf8');
    for (const event of [
      'developer_self_registered',
      'admin_developer_blocked',
      'admin_developer_unblocked',
    ]) {
      expect(runbook).toContain(event);
    }
  });
});

describe('highlightCode', () => {
  it('marks dotenv keys and URLs', () => {
    const html = highlightCode('CRAFTLOGIN_ISSUER=https://craftlogin.com');
    expect(html).toContain('<span class="tok-key">CRAFTLOGIN_<wbr>ISSUER</span>=');
    expect(html).toContain('<span class="tok-url">https://craftlogin.com</span>');
  });

  it('distinguishes JSON keys from string values', () => {
    const html = highlightCode('{\n  "sub": "4a11ca60",\n  "picture": "https://x/y"\n}');
    expect(html).toContain('<span class="tok-key">&quot;sub&quot;</span>:');
    expect(html).toContain('<span class="tok-string">&quot;4a11ca60&quot;</span>');
    expect(html).toContain('<span class="tok-string">&quot;https://x/y&quot;</span>');
  });

  it('marks HTTP methods, headers, and form keys', () => {
    const html = highlightCode(
      'POST /oauth2/token\nContent-Type: application/x-www-form-urlencoded\n\ngrant_type=authorization_code',
    );
    expect(html).toContain('<span class="tok-keyword">POST</span>');
    expect(html).toContain('<span class="tok-key">Content-Type</span>: ');
    expect(html).toContain('<span class="tok-key">grant_<wbr>type</span>=');
  });

  it('marks angle and brace placeholders, including inside URLs', () => {
    const html = highlightCode('&state=<random-value>\nhttps://x/avatar/{uuid}');
    expect(html).toContain('<span class="tok-placeholder">&lt;random-value&gt;</span>');
    expect(html).toContain('<span class="tok-url">https://x/avatar/</span>');
    expect(html).toContain('<span class="tok-placeholder">{uuid}</span>');
  });

  it('marks sample values as placeholders but leaves real addresses alone', () => {
    const html = highlightCode(
      'ID=cl_replace_me\nURI=https://example.com/a\n&uri=https%3A%2F%2Fexample.com%2Fa&x=1\nISSUER=https://craftlogin.com',
    );
    expect(html).toContain('<span class="tok-placeholder">cl_replace_me</span>');
    expect(html).toContain('<span class="tok-placeholder">https://example.com/a</span>');
    expect(html).toContain(
      '<span class="tok-placeholder">https%3A%2F%2Fexample.com%2Fa</span>&amp;',
    );
    expect(html).toContain('<span class="tok-url">https://craftlogin.com</span>');
  });

  it('offers line breaks inside and after a long name, so neither it nor its value splits', () => {
    expect(highlightCode('KEY=value')).toBe('<span class="tok-key">KEY</span>=<wbr>value');
    expect(highlightCode('LOGOUT_URI=<your_uri>')).toBe(
      '<span class="tok-key">LOGOUT_<wbr>URI</span>=<wbr><span class="tok-placeholder">&lt;your_uri&gt;</span>',
    );
  });

  it('escapes every token and gap so code cannot inject markup', () => {
    const html = highlightCode('<img src=x>\n"a&b" = c');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('"a&b"');
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('&quot;a&amp;b&quot;');
  });

  it('leaves prose untouched except URLs and comments', () => {
    const html = highlightCode('Read https://craftlogin.com/llms-full.txt first.');
    expect(html).toContain('<span class="tok-url">https://craftlogin.com/llms-full.txt</span>');
    expect(html).toContain(' first.');
  });
});

describe('code-block token styles', () => {
  it('styles every token class on the shared code block', () => {
    for (const kind of ['key', 'string', 'url', 'keyword', 'number', 'placeholder', 'comment']) {
      expect(uiControlStyles).toContain(`.tok-${kind}`);
    }
  });
});
