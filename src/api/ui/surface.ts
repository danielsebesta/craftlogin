import { pixelDither, pixelFrame } from './pixel.js';

// Seven steps of two pixels to the point and back, as an outline.
const chevronSteps = [0, 1, 2, 3, 2, 1, 0];
const chevron = [
  ...chevronSteps.flatMap((step, row): string[] => [
    `${(step * 2 + 4).toString()}px ${(row * 2).toString()}px`,
    `${(step * 2 + 4).toString()}px ${(row * 2 + 2).toString()}px`,
  ]),
  ...chevronSteps
    .map((step, row): string[] => [
      `${(step * 2).toString()}px ${(row * 2 + 2).toString()}px`,
      `${(step * 2).toString()}px ${(row * 2).toString()}px`,
    ])
    .reverse()
    .flat(),
].join(', ');

/** For renderMessageCard, which is the card of every page that reports or asks one thing. */
export const messageCardStyles = `
.consent-card {
  display: grid;
  gap: var(--s5);
}

.consent-title {
  display: grid;
  gap: var(--s2);
  min-width: 0;
  text-align: center;
}

.consent-title h1 {
  font-size: var(--t-xl);
}

.consent-title .lead {
  margin-inline: auto;
}

/* The mark above the heading of a page that only reports an outcome. */
.message-icon {
  width: 3rem;
  height: 3rem;
  padding: var(--s3);
  margin: 0 auto var(--s2);
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
}

.message-icon-danger {
  color: var(--danger);
}

.message-icon-neutral {
  color: var(--muted);
}

.message-icon-success {
  color: var(--accent);
}

/* Browsers leave the colors of an SVG alone, also its background. */
@media (forced-colors: active) {
  .message-icon {
    color: CanvasText;
    background: Canvas;
  }
}

/* The main action comes first in the markup and is drawn on the right, on phones on top. */
.consent-actions {
  display: flex;
  flex-direction: row-reverse;
  gap: var(--s3);
}

.consent-actions > * {
  flex: 1;
}

/* What the question on the card is about, one icon row each. */
.message-facts {
  display: grid;
  gap: var(--s3);
  padding: 0;
  font-size: var(--t-sm);
  list-style: none;
}

.message-facts li {
  display: flex;
  gap: var(--s3);
}

.message-facts .list-icon {
  color: var(--muted);
}

@media (max-width: 40rem) {
  .consent-actions {
    flex-direction: column;
  }
}
`;

export const signInSurfaceStyles = `${messageCardStyles}
.signin {
  padding-block: var(--s5) var(--s6);
}

.signin-head {
  display: grid;
  gap: var(--s1);
  justify-items: center;
  text-align: center;
}

.signin-pair {
  display: flex;
  gap: var(--s3);
  align-items: center;
  margin-bottom: var(--s2);
}

/* Three dots that pass a light on. Browsers round the steps of a repeating gradient, so each dot is
   drawn by itself. */
.signin-connector {
  --dot: linear-gradient(var(--line-strong), var(--line-strong));
  --lit: linear-gradient(var(--accent), var(--accent));
  width: 2rem;
  height: 0.25rem;
  background:
    var(--dot) left / 0.25rem 100% no-repeat,
    var(--dot) center / 0.25rem 100% no-repeat,
    var(--dot) right / 0.25rem 100% no-repeat;
}

@media (forced-colors: active) {
  .signin-connector {
    --dot: linear-gradient(CanvasText, CanvasText);
    --lit: linear-gradient(Highlight, Highlight);
    forced-color-adjust: none;
  }
}

.signin-face {
  flex: none;
  width: 4rem;
  height: 4rem;
  image-rendering: pixelated;
}

.signin-face-unknown {
  color: var(--line);
  background: var(--surface-raised);
}

.signin-prefix,
.signin-owner {
  color: var(--muted);
  font-size: var(--t-sm);
}

.signin-owner bdi {
  color: var(--text);
}

.signin-name-long {
  font-size: var(--t-lg);
}

/* Stacked combining marks in a name end at its own box, so they never cover the owner or the
   rows below. The padding leaves room for the marks that real names need, which in Burmese
   reach far below the line. */
.signin-head h1,
.signin-access h2 {
  padding-block: var(--s1) var(--s2);
  margin-block: calc(-1 * var(--s1)) calc(-1 * var(--s2));
  overflow: hidden;
}

/* Inline, so the badge stays with the last word of a name that wraps. */
.signin-head .verification-badge {
  margin-left: var(--s2);
  vertical-align: middle;
}

.signin-list {
  display: grid;
  gap: var(--s2);
  padding: 0;
  list-style: none;
}

.signin-list li {
  display: flex;
  gap: var(--s3);
  align-items: flex-start;
  min-width: 0;
}

.signin-access {
  display: grid;
  gap: var(--s2);
}

.signin-access h2,
.signin-details h2 {
  font-family: var(--font-sans);
  font-size: var(--t-sm);
}

.signin-receives .list-icon {
  color: var(--accent);
}

.signin-never .list-icon,
.signin-facts .list-icon {
  color: var(--muted);
}

.signin-details {
  color: var(--muted);
  font-size: var(--t-sm);
}

/* As high as a control for a finger, and one line high for the layout. */
.signin-details summary {
  display: flex;
  gap: var(--s3);
  align-items: center;
  min-height: var(--control-height);
  margin-block: calc((1.5rem - var(--control-height)) / 2);
  cursor: pointer;
  list-style: none;
}

.signin-details summary::-webkit-details-marker {
  display: none;
}

/* The icon set has no chevron. Without text, a screen reader has no sign to announce. */
.signin-details summary::before,
.method-option::after {
  flex: none;
  width: 0.625rem;
  height: 0.875rem;
  content: "";
  background: var(--muted);
  clip-path: polygon(${chevron});
  transition: rotate var(--motion-duration) steps(2);
}

/* Takes the width of an icon, so the text lines up with the rows above. */
.signin-details summary::before {
  margin-inline: 0.4375rem;
}

.signin-details[open] summary::before,
.method-item:has(input:checked) .method-option::after {
  rotate: 90deg;
}

.signin-details summary:hover {
  color: var(--text);
}

.signin-details > :not(summary) {
  margin-top: var(--s3);
}

.signin-details h2 {
  color: var(--text);
}

/* Closes the card on every step: where the player goes next and who checked the application. */
.signin-facts {
  gap: var(--s1);
  padding-top: var(--s4);
  color: var(--muted);
  font-size: var(--t-sm);
  border-top: 2px solid var(--line);
}

.signin-facts code {
  color: var(--text);
  font-weight: var(--weight-strong);
}

.signin-fact-warning,
.signin-fact-warning .list-icon {
  color: var(--text);
}

/* The question, the player it asks about, then the way out of the wrong account. */
.signin-identity {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--s1) var(--s3);
  align-items: center;
  padding: var(--s3) var(--s4);
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
}

.signin-identity h2,
.signin-identity p:not(.signin-player) {
  font-family: var(--font-sans);
  color: var(--muted);
  font-size: var(--t-sm);
  font-weight: var(--weight-medium);
}

.signin-player {
  grid-column: 1 / -1;
  font-size: var(--t-xl);
  font-weight: var(--weight-strong);
  line-height: 1.25;
  font-family: var(--font-pixel);
}

/* Drawn beside the question, although it comes after the name in the markup. */
.signin-identity form {
  grid-area: 1 / 2;
}

/* As high as a control for a finger, and one line high for the layout. */
.signin-switch {
  min-height: var(--control-height);
  padding: 0;
  margin-block: calc((1.5rem - var(--control-height)) / 2);
  color: var(--muted);
  font-size: var(--t-sm);
  text-decoration: underline;
  text-underline-offset: 0.25em;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.signin-switch:hover {
  color: var(--text);
}

/* The indent makes up for the space that follows the last letter, so the code is centered. */
.signin-code {
  min-height: 3.5rem;
  font-size: var(--t-2xl);
  font-weight: var(--weight-strong);
  line-height: 1.25;
  letter-spacing: 0.3em;
  text-align: center;
  text-indent: 0.3em;
  font-family: var(--font-pixel-mono);
}

.signin-methods legend {
  margin-bottom: var(--s3);
  font-weight: var(--weight-strong);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

.method-item {
  --edge: var(--line);
  ${pixelFrame}
}

.method-item + .method-item {
  margin-top: var(--s2);
}

.method-option {
  display: flex;
  gap: var(--s3);
  align-items: center;
  min-width: 0;
  padding: var(--s3) var(--s4) var(--s3) var(--s3);
  cursor: pointer;
}

.method-option .list-icon {
  width: 2.5rem;
  height: 2.5rem;
  padding: 0.5rem;
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
}

@media (forced-colors: active) {
  .method-option .list-icon {
    background: Canvas;
  }
}

.method-option:hover {
  background: ${pixelDither('var(--surface-raised)')};
  clip-path: var(--pixel-clip-inside);
}

.method-option:has(input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: -4px;
}

.method-option-text {
  display: grid;
  flex: 1;
  min-width: 0;
  line-height: 1.4;
}

.method-option strong {
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
  font-weight: var(--weight-medium);
}

.method-option small {
  color: var(--muted);
  font-size: var(--t-xs);
}

.method-item:has(input:checked) {
  --edge: var(--line-strong);
}

/* Works without the script. A browser without :has() drops the rule and shows every panel. */
.method-item:not(:has(input:checked)) .method-panel {
  display: none;
}

.method-single,
.method-panel,
.method-instructions,
.method-status {
  display: grid;
  gap: var(--s4);
  min-width: 0;
}

.method-single h2 {
  font-size: var(--t-lg);
}

.method-panel .steps {
  font-size: var(--t-sm);
}

.signin-status {
  font-size: var(--t-sm);
  font-family: var(--font-pixel);
}

.method-panel .button {
  font-size: var(--t-base);
}

.method-item .method-panel {
  padding: var(--s2) var(--s4) var(--s4);
}

.signin-address-row {
  display: grid;
  gap: var(--s2);
}

/* No grid or flex box: Firefox would put the text before and after <wbr> on lines of their own. */
.signin-address {
  display: block;
  padding: var(--s4) var(--s3);
  text-align: center;
  color: var(--text);
  background-color: var(--bg);
  --edge: var(--line);
  ${pixelFrame}
  font-size: var(--t-xl);
  font-weight: var(--weight-strong);
  line-height: 1.25;
  overflow-wrap: anywhere;
  user-select: all;
  font-family: var(--font-pixel-mono);
}

.method-instructions:not([hidden]) + .method-status {
  padding-top: var(--s4);
  border-top: 2px solid var(--line);
}

.skin-steps > li > a {
  display: flex;
  width: 100%;
  margin-block: var(--s2);
}

.skin-steps .method-status {
  margin-top: var(--s2);
}

.skin-lookup-result {
  display: flex;
  gap: var(--s3);
  align-items: center;
  min-height: 2rem;
}

.skin-lookup-avatar {
  flex: none;
  width: 2rem;
  height: 2rem;
  image-rendering: pixelated;
}

.signin-status {
  display: flex;
  gap: var(--s3);
  align-items: baseline;
  color: var(--text);
  transition: color var(--motion-duration) ease-out;
}

.signin-status::before {
  flex: none;
  width: 0.75rem;
  height: 0.75rem;
  content: "";
  background: var(--accent);
}

.signin-status[data-state="verified"] {
  color: var(--accent);
}

.signin-status[data-state="expired"],
.signin-status[data-state="network"],
.signin-status[data-state="stopped"] {
  color: var(--danger-strong);
}

.signin-status[data-state="expired"]::before,
.signin-status[data-state="network"]::before,
.signin-status[data-state="stopped"]::before {
  background: var(--danger);
}

/* While the page waits, a light runs around the square in eight steps. */
.signin-status[data-state="pending"]::before {
  --cell: linear-gradient(var(--accent), var(--accent));
  --trail: linear-gradient(var(--line-strong), var(--line-strong));
  background:
    var(--cell) 0 0 / 4px 4px no-repeat,
    var(--trail) 0 50% / 4px 4px no-repeat,
    var(--surface-raised);
}

@media (prefers-reduced-motion: no-preference) {
  .signin-status[data-state="pending"]::before {
    animation: signin-wait 0.96s steps(1) infinite;
  }

  .signin-connector {
    animation: signin-pass 1.2s steps(1) infinite;
  }
}

@keyframes signin-wait {
  0% {
    background-position: 0 0, 0 50%, 0 0;
  }

  12.5% {
    background-position: 50% 0, 0 0, 0 0;
  }

  25% {
    background-position: 100% 0, 50% 0, 0 0;
  }

  37.5% {
    background-position: 100% 50%, 100% 0, 0 0;
  }

  50% {
    background-position: 100% 100%, 100% 50%, 0 0;
  }

  62.5% {
    background-position: 50% 100%, 100% 100%, 0 0;
  }

  75% {
    background-position: 0 100%, 50% 100%, 0 0;
  }

  87.5% {
    background-position: 0 50%, 0 100%, 0 0;
  }
}

@keyframes signin-pass {
  0%,
  100% {
    background-image: var(--lit), var(--dot), var(--dot);
  }

  25% {
    background-image: var(--dot), var(--lit), var(--dot);
  }

  50% {
    background-image: var(--dot), var(--dot), var(--lit);
  }

  75% {
    background-image: var(--dot), var(--dot), var(--dot);
  }
}

/* Cancel is as wide as its label, so the button that grants access is the large one. */
.signin-card .consent-actions {
  flex-direction: row-reverse;
}

.signin-card .signin-cancel:not(:only-child) {
  flex: none;
}

.signin-card .consent-actions form > .button {
  width: 100%;
}

/* A laptop shows the confirmation of an application with a long name on one screen. */
@media (max-height: 60rem) {
  .signin-card {
    gap: var(--s4);
  }
}

@media (max-width: 40rem) {
  .signin {
    padding-block: var(--s2) var(--s5);
  }

  /* Keeps Continue on a 390x844 screen for a long name, a long host and a wrong code. */
  .signin-card {
    gap: var(--s3);
  }

  .signin-card > .field,
  .signin-access,
  .signin-receives {
    gap: var(--s1);
  }

  .method-option {
    gap: var(--s2);
    padding: var(--s2) var(--s3) var(--s2) var(--s2);
  }

  .signin-pair {
    margin-bottom: var(--s1);
  }

  .signin-facts {
    padding-top: var(--s3);
  }

  .signin-receives {
    font-size: var(--t-sm);
  }

  .signin-identity {
    row-gap: 0;
    padding: var(--s2) var(--s3);
  }

  .signin-code {
    min-height: 3rem;
    font-size: var(--t-xl);
  }

  .signin-address {
    font-size: var(--t-lg);
  }
}

/* Too narrow for the question and the way out on one line. */
@media (max-width: 23rem) {
  .signin-identity form {
    grid-area: auto / 1 / auto / -1;
  }
}
`;
