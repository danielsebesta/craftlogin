import { readFile } from 'node:fs/promises';

import type { FastifyInstance } from 'fastify';

import { backgroundAssetRouteSchema } from './schemas.js';
import { pictureRoute, SCENE_PICTURES } from './ui/backdrop.js';

export function registerBackgroundAssetRoutes(server: FastifyInstance): void {
  for (const { file } of SCENE_PICTURES) {
    const fileUrl = new URL(`../../public/${file}`, import.meta.url);
    server.get(
      pictureRoute(file),
      { schema: backgroundAssetRouteSchema },
      async (_request, reply): Promise<void> => {
        const payload = await readFile(fileUrl);
        void reply.header('cache-control', 'public, max-age=31536000, immutable');
        await reply.type(file.endsWith('.webp') ? 'image/webp' : 'image/png').send(payload);
      },
    );
  }
}
