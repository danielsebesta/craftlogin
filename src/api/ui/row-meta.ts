/**
 * The muted line under the title of a `.row-list` row, for every row that lists several facts:
 * applications, developers, sessions and connected applications. The stylesheet draws the dots
 * between the parts, so a line that wraps never ends or starts with one. `parts` are trusted
 * markup and must not hold a separator of their own.
 */
export function renderRowMeta(parts: readonly string[]): string {
  return `<p class="row-list-meta row-list-parts">${parts.map((part): string => `<span>${part}</span>`).join('')}</p>`;
}
