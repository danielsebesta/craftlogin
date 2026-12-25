import type { FastifyRequest } from 'fastify';

export interface IconUpload {
  readonly bytes?: Buffer;
  readonly csrfToken?: string;
  readonly tooLarge: boolean;
}

/**
 * Undefined means a malformed body, for example one that was cut off. Unexpected files are
 * drained so the multipart stream finishes; oversized files surface via the truncation flag
 * rather than an exception.
 */
export async function readIconUpload(request: FastifyRequest): Promise<IconUpload | undefined> {
  let bytes: Buffer | undefined;
  let csrfToken: string | undefined;
  let tooLarge = false;

  try {
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const uploaded = await part.toBuffer();
        if (part.fieldname !== 'icon') {
          continue;
        }
        if (part.file.truncated) {
          tooLarge = true;
          continue;
        }
        // Browsers send an empty file when nothing was chosen.
        if (uploaded.byteLength > 0) {
          bytes = uploaded;
        }
        continue;
      }
      if (part.fieldname === 'csrfToken' && typeof part.value === 'string') {
        csrfToken = part.value;
      }
    }
  } catch (error: unknown) {
    // A wrong content type and too many parts are typed client errors. Only a body without a
    // boundary or without its end makes the parser throw a plain error.
    if (error instanceof Error && 'statusCode' in error) {
      throw error;
    }
    return undefined;
  }

  return {
    ...(bytes === undefined ? {} : { bytes }),
    ...(csrfToken === undefined ? {} : { csrfToken }),
    tooLarge,
  };
}
