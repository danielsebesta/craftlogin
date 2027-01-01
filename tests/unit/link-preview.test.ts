import { loadImage } from '@napi-rs/canvas';
import { fastify, type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { registerBrandAssetRoutes } from '../../src/api/brand-assets.js';
import { registerDocsRoutes } from '../../src/api/docs-routes.js';
import { registerFontAssetRoutes } from '../../src/api/font-assets.js';
import { registerLegalRoutes } from '../../src/api/legal-routes.js';
import { registerSharedSchemas } from '../../src/api/schemas.js';
import { renderPageDocument, SHARE_CARD } from '../../src/api/ui/document.js';
import { FONT_FILES, fontRoute } from '../../src/api/ui/fonts.js';

const ISSUER = 'https://login.example';

const servers: FastifyInstance[] = [];

function buildServer(): FastifyInstance {
  const server = fastify();
  servers.push(server);
  registerSharedSchemas(server);
  registerBrandAssetRoutes(server);
  registerFontAssetRoutes(server);
  registerDocsRoutes(server, { issuer: ISSUER });
  registerLegalRoutes(server, { issuer: ISSUER });
  return server;
}

function metaContent(html: string, property: string): string | undefined {
  return new RegExp(`<meta property="${property}" content="([^"]*)">`, 'u').exec(html)?.[1];
}

afterEach(async (): Promise<void> => {
  await Promise.all(servers.splice(0).map((server): Promise<void> => server.close()));
});

describe('link previews', (): void => {
  it('points every address of a public page at one canonical URL', async (): Promise<void> => {
    const server = buildServer();

    for (const [url, canonical] of [
      ['/docs', `${ISSUER}/docs/`],
      ['/docs/', `${ISSUER}/docs/`],
      ['/privacy', `${ISSUER}/privacy`],
      ['/privacy/', `${ISSUER}/privacy`],
      ['/terms', `${ISSUER}/terms`],
      ['/terms/', `${ISSUER}/terms`],
    ] as const) {
      const { body } = await server.inject({ method: 'GET', url });

      expect(body, url).toContain(`<link rel="canonical" href="${canonical}">`);
      expect(metaContent(body, 'og:url'), url).toBe(canonical);
      expect(metaContent(body, 'og:type'), url).toBe('website');
      expect(metaContent(body, 'og:site_name'), url).toBe('CraftLogin');
      expect(metaContent(body, 'og:title'), url).toBe(/<title>([^<]*)<\/title>/u.exec(body)?.[1]);
      expect(metaContent(body, 'og:description'), url).toBe(
        /<meta name="description" content="([^"]*)">/u.exec(body)?.[1],
      );
      expect(body, url).toContain('<meta name="twitter:card" content="summary_large_image">');
    }
  });

  it('never takes the origin from the request', async (): Promise<void> => {
    const { body } = await buildServer().inject({
      headers: { host: 'attacker.example', 'x-forwarded-host': 'attacker.example' },
      method: 'GET',
      url: '/privacy',
    });

    expect(body).toContain(`<link rel="canonical" href="${ISSUER}/privacy">`);
    expect(body).not.toContain('attacker.example');
  });

  it('serves the picture it advertises, in the advertised size', async (): Promise<void> => {
    const server = buildServer();
    const { body } = await server.inject({ method: 'GET', url: '/docs/' });
    const image = metaContent(body, 'og:image');

    expect(image).toBe(`${ISSUER}/assets/${SHARE_CARD.file}`);
    expect(metaContent(body, 'og:image:alt')).toBeTruthy();
    expect(metaContent(body, 'og:image:width')).toBe('1200');
    expect(metaContent(body, 'og:image:height')).toBe('630');

    const card = await server.inject({ method: 'GET', url: `/assets/${SHARE_CARD.file}` });
    expect(card.statusCode).toBe(200);
    expect(card.headers['content-type']).toBe('image/jpeg');
    expect(card.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const picture = await loadImage(card.rawPayload);
    expect([picture.width, picture.height]).toEqual([1200, 630]);
  });

  it('escapes page text inside the tags', (): void => {
    const html = renderPageDocument({
      content: '',
      description: 'A "quoted" <b>description</b>',
      header: { brand: 'CraftLogin' },
      mainClass: 'container',
      share: { issuer: ISSUER, path: '/docs/' },
      stylesheet: '/assets/docs.css',
      title: '"><script>alert(1)</script>',
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(metaContent(html, 'og:title')).toBe('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(metaContent(html, 'og:description')).toBe(
      'A &quot;quoted&quot; &lt;b&gt;description&lt;/b&gt;',
    );
  });
});

describe('font preloading', (): void => {
  it('preloads the text fonts ahead of the stylesheet', async (): Promise<void> => {
    const server = buildServer();
    const { body } = await server.inject({ method: 'GET', url: '/privacy' });
    const preloads = [...body.matchAll(/<link rel="preload" href="([^"]+)"([^>]*)>/gu)];

    expect(preloads.map((match): string | undefined => match[1])).toEqual([
      fontRoute(FONT_FILES.text),
      fontRoute(FONT_FILES.pixelText),
      fontRoute(FONT_FILES.pixelTextBold),
    ]);
    for (const [tag, href, attributes] of preloads) {
      // Without crossorigin the browser fetches the font a second time.
      expect(attributes).toBe(' as="font" type="font/woff2" crossorigin');
      expect(body.indexOf(tag)).toBeLessThan(body.indexOf('<link rel="stylesheet"'));
      const font = await server.inject({ method: 'GET', url: href ?? '' });
      expect(font.statusCode).toBe(200);
      expect(font.headers['content-type']).toBe('font/woff2');
    }
  });
});
