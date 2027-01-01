import { readFile } from 'node:fs/promises';

import type { FastifyInstance } from 'fastify';

import { fontAssetRouteSchema } from './schemas.js';
import { FONT_FILES, fontRoute } from './ui/fonts.js';

interface FontAsset {
  readonly cacheControl: string;
  readonly contentType: 'font/woff2' | 'text/plain; charset=utf-8';
  readonly file: string;
}

const fontAssets: readonly FontAsset[] = [
  ...Object.values(FONT_FILES).map((file): FontAsset => ({
    cacheControl: 'public, max-age=31536000, immutable',
    contentType: 'font/woff2',
    file,
  })),
  ...['OFL.txt', 'Geist-OFL.txt'].map((file): FontAsset => ({
    cacheControl: 'public, max-age=3600',
    contentType: 'text/plain; charset=utf-8',
    file,
  })),
];

export function registerFontAssetRoutes(server: FastifyInstance): void {
  for (const asset of fontAssets) {
    const fileUrl = new URL(`../../public/fonts/${asset.file}`, import.meta.url);
    server.get(
      fontRoute(asset.file),
      { schema: fontAssetRouteSchema },
      async (_request, reply): Promise<void> => {
        const payload = await readFile(fileUrl);
        void reply.header('cache-control', asset.cacheControl);
        await reply.type(asset.contentType).send(payload);
      },
    );
  }
}
