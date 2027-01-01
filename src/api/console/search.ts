import { english } from '../../locales/en.js';
import { escapeHtml } from '../html.js';

/** A Minecraft name or UUID, with room for the spaces of a careless paste. */
export const DEVELOPER_SEARCH_MAX_LENGTH = 64;
/** The one filter of the developer list, as the `filter` parameter carries it. */
export const BLOCKED_FILTER = 'blocked';

export interface SearchFormInput {
  readonly action: string;
  readonly hint: string;
  readonly label: string;
  readonly maxLength: number;
  readonly query: string;
}

export function renderSearchForm(input: SearchFormInput): string {
  const strings = english.developer.search;
  const clear =
    input.query === ''
      ? ''
      : `
            <a class="button button-quiet" href="${escapeHtml(input.action)}">${escapeHtml(strings.clearAction)}</a>`;
  return `<form class="field console-toolbar" action="${escapeHtml(input.action)}" method="get" role="search">
          <label for="console-search">${escapeHtml(input.label)}</label>
          <div class="console-search">
            <input id="console-search" name="q" type="search" maxlength="${input.maxLength.toString()}" autocomplete="off" spellcheck="false" aria-describedby="console-search-hint" value="${escapeHtml(input.query)}">
            <button class="button button-secondary" type="submit">${escapeHtml(strings.action)}</button>${clear}
          </div>
          <small class="field-hint" id="console-search-hint">${escapeHtml(input.hint)}</small>
        </form>`;
}

/** `pageUrl` gives the address of another page of the same search. */
export function renderPagination(
  current: { readonly page: number; readonly pageCount: number },
  pageUrl: (page: number) => string,
): string {
  const { page, pageCount } = current;
  if (pageCount === 1) {
    return '';
  }
  const strings = english.developer.search;
  const link = (target: number, rel: string, label: string): string =>
    target < 1 || target > pageCount
      ? ''
      : `<a class="button button-secondary" rel="${rel}" href="${escapeHtml(pageUrl(target))}">${escapeHtml(label)}</a>`;
  return `<nav class="console-pages" aria-label="${escapeHtml(strings.pagesLabel)}">
          ${link(page - 1, 'prev', strings.previousPage)}
          <span>${escapeHtml(strings.pagePosition(page, pageCount))}</span>
          ${link(page + 1, 'next', strings.nextPage)}
        </nav>`;
}
