import { z } from 'zod';

export const ADMIN_PAGE_SIZE = 50;

const requestedPageSchema = z.int().positive();

export interface Page<Item> {
  readonly items: readonly Item[];
  readonly page: number;
  readonly pageCount: number;
  readonly total: number;
}

interface PageWindow {
  readonly page: number;
  readonly pageCount: number;
  readonly skip: number;
  readonly take: number;
}

/** A page past the end becomes the last page, so a link stays valid after rows disappear. */
export function pageWindow(total: number, requestedPage = 1): PageWindow {
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const page = Math.min(requestedPageSchema.parse(requestedPage), pageCount);
  return { page, pageCount, skip: (page - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE };
}
