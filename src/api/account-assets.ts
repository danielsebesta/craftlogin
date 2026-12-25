import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { messageCardStyles } from './ui/surface.js';

const accountPageStyles = `
.account-page {
  display: grid;
  gap: var(--s7);
  max-width: 48rem;
  margin-inline: auto;
}

.account-section {
  display: grid;
  gap: var(--s4);
  justify-items: start;
}

.account-section > p {
  color: var(--muted);
}

.account-services {
  width: 100%;
}

.account-services .app-tile {
  align-self: flex-start;
}

/* On phones the button sits under the text: a tile and a gap in, less its own padding. */
@media (max-width: 40rem) {
  .account-services > li {
    row-gap: 0;
  }

  .account-services form {
    flex-basis: 100%;
    padding-left: calc(2rem + var(--s4) - var(--s2));
  }
}

.account-identity {
  display: flex;
  gap: var(--s4);
  align-items: center;
}

/* The face is 8x8 pixels, so 4rem draws every pixel at the same size. */
.account-identity-face {
  flex: none;
  width: 4rem;
  height: 4rem;
  image-rendering: pixelated;
}

.account-identity-text {
  display: grid;
  gap: var(--s1);
  min-width: 0;
  color: var(--muted);
  font-size: var(--t-sm);
}

.account-identity-name {
  color: var(--text);
  font-size: var(--t-lg);
  font-weight: 700;
}

/* A page with a single message card is as narrow as the sign-in pages. */
.account-message {
  --page-width: var(--auth-width);
}
`;

export const accountStyles = `${uiBaseStyles}${uiControlStyles}${messageCardStyles}${accountPageStyles}`;
