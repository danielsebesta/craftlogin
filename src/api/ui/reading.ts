/**
 * Larger type for pages people read from top to bottom. The pixel font has nine cells per
 * em, so 18, 27 and 36 pixels draw even strokes. Phones keep the base size: their density
 * hides uneven strokes and the line length matters more.
 */
export const readingStyles = `
@media (min-width: 48rem) {
  .reading {
    font-size: 1.125rem;
  }

  .reading h1 {
    font-size: 2.25rem;
  }

  .reading h2 {
    font-size: 1.6875rem;
  }

  .reading h3 {
    font-size: 1.125rem;
  }
}
`;
