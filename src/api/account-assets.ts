import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { messageCardStyles } from './ui/surface.js';

const accountPageStyles = `
.account-page {
  display: grid;
  gap: var(--s6);
  max-width: 48rem;
  margin-inline: auto;
}

.account-page > .account-section {
  margin-top: var(--s3);
}

.account-section {
  display: grid;
  gap: var(--s4);
}

.account-section-title {
  display: grid;
  flex: 1 1 20rem;
  gap: var(--s1);
  min-width: 0;
}

.account-section-title p {
  color: var(--muted);
  font-size: var(--t-sm);
}

.account-empty {
  padding-block: var(--s6);
  color: var(--muted);
  text-align: center;
}

.account-services > li {
  padding: var(--s4) var(--panel-padding);
}

.account-services .app-tile {
  align-self: flex-start;
}

/* Set apart from the connections, because this is the only thing here that cannot be undone. */
.account-delete {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s4) var(--s5);
  align-items: center;
  justify-content: space-between;
  padding-top: var(--s6);
  border-top: 2px solid var(--line);
}

/* On phones the button sits under the text: a tile and a gap in, less its own padding. */
@media (max-width: 40rem) {
  .account-services > li {
    row-gap: 0;
  }

  .account-services form {
    flex-basis: 100%;
    margin-bottom: calc(-1 * var(--s2));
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

.account-identity-text code {
  font-size: var(--t-xs);
}

.account-identity-name {
  color: var(--text);
  font-size: var(--t-xl);
  font-weight: var(--weight-strong);
  line-height: 1.25;
  font-family: var(--font-pixel);
}

/* Inside a message the player is a part of the card, not a card of its own. */
.consent-card .account-identity {
  padding: var(--s3) var(--s4);
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
}

/* A page with a single message card is as narrow as the sign-in pages. */
.account-message {
  --page-width: var(--auth-width);
}
`;

export const accountStyles = `${uiBaseStyles}${uiControlStyles}${messageCardStyles}${accountPageStyles}`;
