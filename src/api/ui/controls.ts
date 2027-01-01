import { hoverMask, pixelDither, pixelFrame, pixelFrameTop } from './pixel.js';

export const uiControlStyles = `
.button {
  --button-ink: var(--control-ink);
  --button-bg: var(--control);
  --button-border: var(--control);
  --button-hover-ink: var(--control-ink);
  --button-hover-bg: var(--control-strong);
  --button-hover-border: var(--control-strong);
  --button-active-bg: var(--control);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--s2);
  min-width: 0;
  max-width: 100%;
  min-height: var(--control-height);
  padding: 0.5rem 1rem;
  color: var(--button-ink);
  text-align: center;
  text-decoration: none;
  white-space: normal;
  overflow-wrap: anywhere;
  font-weight: var(--weight-medium);
  background-color: var(--button-bg);
  --edge: var(--button-border);
  ${pixelFrame}
  position: relative;
  isolation: isolate;
  cursor: pointer;
  transition: color 0s linear calc(var(--motion-duration) / 2);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

/* The fill of the hovered button. It runs in cell by cell behind the label. */
.button::before {
  position: absolute;
  inset: 0;
  z-index: -1;
  content: "";
  background: var(--button-hover-bg);
  clip-path: var(--pixel-clip-inside);
  mask: ${hoverMask} -832px 0 / 832px 16px repeat-y;
  transition: mask-position calc(3 * var(--motion-duration)) steps(26);
}

.button:where(:not(:disabled, [aria-disabled="true"])):hover {
  --edge: var(--button-hover-border);
  color: var(--button-hover-ink);
}

.button:where(:not(:disabled, [aria-disabled="true"])):hover::before {
  mask-position: 0 0;
}

/* A pressed button sinks by one step. */
.button:where(:not(:disabled, [aria-disabled="true"])):active {
  --edge: var(--button-hover-border);
  color: var(--button-hover-ink);
  translate: 0 2px;
}

.button:where(:not(:disabled, [aria-disabled="true"])):active::before {
  background: var(--button-active-bg);
}

@media (forced-colors: active) {
  .button::before {
    display: none;
  }
}

.button-secondary {
  --button-ink: var(--text);
  --button-bg: transparent;
  --button-border: var(--line-strong);
  --button-hover-ink: var(--text);
  --button-hover-bg: var(--surface);
  --button-hover-border: var(--line-strong);
  --button-active-bg: var(--surface);
}

.button-danger {
  --button-ink: var(--danger-strong);
  --button-bg: transparent;
  --button-border: var(--danger);
  --button-hover-ink: var(--bg);
  --button-hover-bg: var(--danger);
  --button-hover-border: var(--danger);
  --button-active-bg: var(--danger-strong);
}

.button-quiet {
  --button-ink: var(--muted);
  --button-bg: transparent;
  --button-border: transparent;
  --button-hover-ink: var(--text);
  --button-hover-bg: var(--surface);
  --button-hover-border: transparent;
  --button-active-bg: var(--surface);
  padding-inline: var(--s2);
}

/* Neutral quiet actions never inherit danger styling; destructive navigation opts in. */
.button-danger-quiet {
  --button-ink: var(--danger-strong);
  --button-hover-ink: var(--danger-strong);
}

.button:disabled,
.button[aria-disabled="true"] {
  cursor: not-allowed;
  opacity: 0.55;
}

/* An invisible line with every label keeps the button as wide as its longest state, so a
   click never moves what is beside it. */
.copy-button {
  position: relative;
  flex: none;
  flex-direction: column;
  gap: 0;
}

.copy-button-content {
  display: flex;
  gap: var(--s2);
  align-items: center;
}

.copy-button::after {
  height: 0;
  padding-left: calc(1.5rem + var(--s2));
  overflow: hidden;
  white-space: pre;
  visibility: hidden;
  content: attr(data-copy-label) "\\A" attr(data-copied-label) "\\A" attr(data-failed-label);
}

.button-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3);
  align-items: center;
}

.field {
  display: grid;
  gap: var(--s2);
  min-width: 0;
}

.field > label,
.field-label {
  font-size: var(--t-sm);
  font-weight: var(--weight-strong);
  font-family: var(--font-pixel);
}

.field-hint {
  color: var(--muted);
  font-size: var(--t-xs);
}

.field-error {
  color: var(--danger-strong);
  font-size: var(--t-xs);
  font-weight: var(--weight-strong);
}

fieldset {
  padding: 0;
  margin: 0;
  min-inline-size: 0;
  border: 0;
}

legend {
  padding: 0;
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"])),
select,
textarea {
  width: 100%;
  min-height: var(--control-height);
  padding: 0.5rem 0.75rem;
  color: var(--text);
  background-color: var(--bg);
  --edge: var(--line-strong);
  ${pixelFrame}
}

/* Browsers draw placeholders in a gray that is too dark on this background. */
::placeholder {
  color: var(--muted);
  opacity: 1;
}

textarea {
  min-height: 7rem;
  font-family: var(--font-mono);
  font-size: var(--t-sm);
  resize: vertical;
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"])):hover,
select:hover,
textarea:hover {
  --edge: var(--accent);
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"])):focus-visible,
select:focus-visible,
textarea:focus-visible {
  --edge: var(--accent);
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"]))[aria-invalid="true"],
select[aria-invalid="true"],
textarea[aria-invalid="true"] {
  --edge: var(--danger);
}

.choice-group {
  display: grid;
  gap: var(--s2);
}

.choice {
  display: grid;
  grid-template-columns: 1.5rem minmax(0, 1fr);
  gap: var(--s3);
  align-items: start;
  padding: var(--s3) var(--s4);
  --edge: var(--line-strong);
  ${pixelFrame}
  cursor: pointer;
}

.choice:hover {
  --edge: var(--control);
}

.choice input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  margin: 0.25rem 0 0;
  accent-color: var(--accent);
}

.choice:has(input:checked) {
  background-color: var(--surface);
  --edge: var(--control);
}

.choice-title {
  display: block;
  font-weight: var(--weight-strong);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

.choice-hint {
  display: block;
  color: var(--muted);
  font-size: var(--t-xs);
}

.table {
  width: 100%;
  overflow: hidden;
  font-size: var(--t-sm);
  background-color: var(--surface);
  --edge: var(--line-strong);
  ${pixelFrame}
  border-spacing: 0;
  border-collapse: separate;
}

.table :where(th, td) {
  padding: var(--s3);
  text-align: left;
  vertical-align: top;
  border-bottom: 2px solid var(--line);
}

.table tbody tr:last-child > :where(th, td) {
  border-bottom: 0;
}

.table thead th {
  color: var(--muted);
  font-size: var(--t-xs);
  border-bottom: 2px solid var(--line-strong);
}

.table code {
  overflow-wrap: anywhere;
}

.notice {
  padding: var(--s3) var(--s4);
  background-color: var(--surface);
  --edge: var(--line);
  ${pixelFrame}
}

.notice-error {
  color: var(--danger-strong);
  --edge: var(--danger);
}

.verification-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  cursor: help;
}

.verification-badge-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  color: var(--muted);
  background: var(--surface);
  clip-path: var(--pixel-clip);
}

.verification-badge-icon {
  flex: none;
  width: 0.875rem;
  height: 0.875rem;
}

.verification-badge-verified .verification-badge-dot {
  color: var(--control-ink);
  background: var(--accent);
}

/* Forced colors drop the fill, so a border has to draw the shape. */
@media (forced-colors: active) {
  .verification-badge-dot,
  .verification-badge-verified .verification-badge-dot {
    color: CanvasText;
    background: Canvas;
    border: 2px solid CanvasText;
  }
}

.code-block {
  display: block;
  max-width: 100%;
  min-width: 0;
  padding: var(--s4);
  margin: 0;
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: var(--t-sm);
  line-height: var(--leading-normal);
  color: var(--text);
  white-space: pre;
  background-color: var(--surface);
  --edge: var(--line);
  ${pixelFrame}
}

/* Code stays neutral, so the one marked token is the one the reader has to replace. */
.code-block .tok-key,
.code-block .tok-comment {
  color: var(--muted);
}

.code-block .tok-string,
.code-block .tok-url,
.code-block .tok-number {
  color: var(--text);
}

.code-block .tok-keyword {
  color: var(--control-strong);
}

.code-block .tok-placeholder {
  padding-inline: 0.25em;
  color: var(--control-strong);
  background: var(--line);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

@media (forced-colors: active) {
  .code-block .tok-placeholder {
    color: MarkText;
    background: Mark;
  }
}

/* Shared avatar gallery grid and card treatment. */
.avatar-showcase {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 8rem), 1fr));
  gap: var(--s5) var(--s4);
  padding: 0;
  margin: 0;
  list-style: none;
}

.avatar-card {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: var(--s2);
  text-align: center;
}

.avatar-card h3,
.avatar-card p {
  margin: 0;
}

.avatar-card p {
  color: var(--muted);
  font-size: var(--t-sm);
}

/* Views sample nearest texels, so pixelated scaling stays crisp. */
.avatar-card img {
  width: 100%;
  max-width: 7rem;
  height: auto;
  aspect-ratio: 1;
  object-fit: contain;
  image-rendering: pixelated;
}

.avatar-card code {
  color: var(--muted);
  font-size: var(--t-xs);
  overflow-wrap: anywhere;
}

.avatar-credit {
  margin-top: var(--s4);
  color: var(--muted);
  font-size: var(--t-sm);
  text-align: center;
}

/* One panel treatment for grouped cards. A flush card leaves the padding to its content. */
.card {
  min-width: 0;
  padding: var(--panel-padding);
  background-color: var(--surface);
  --edge: var(--line);
  ${pixelFrame}
}

.card-flush {
  position: relative;
  padding: 0;
  overflow: hidden;
}

.card-flush::after {
  ${pixelFrameTop}
}

.section {
  padding-block: var(--s7);
}

.stack {
  display: grid;
  gap: var(--s4);
  min-width: 0;
}

.steps {
  display: grid;
  gap: var(--s3);
  padding-left: var(--s5);
  color: var(--muted);
}

.steps li::marker {
  color: var(--muted);
  font-family: var(--font-mono);
}

.lead {
  max-width: var(--measure);
  color: var(--muted);
}

.summary-list {
  display: grid;
  gap: var(--s3);
  margin: 0;
}

.summary-list > div {
  display: grid;
  grid-template-columns: minmax(0, 10rem) minmax(0, 1fr);
  gap: var(--s3);
}

.summary-list dt {
  font-size: var(--t-xs);
  font-weight: var(--weight-strong);
  color: var(--muted);
}

.summary-list dd {
  min-width: 0;
  margin: 0;
}

.summary-list code {
  overflow-wrap: anywhere;
}

@media (max-width: 40rem) {
  .summary-list > div {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s1);
  }
}

/* Opening row of a page: heading and one line of text, primary action on the right. */
.title-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s4) var(--s5);
  align-items: center;
  justify-content: space-between;
}

.title-row-text {
  display: grid;
  flex: 1 1 20rem;
  gap: var(--s2);
  min-width: 0;
}

/* Compact rows: a leading tile or icon, text that shrinks, then the controls. */
.row-list {
  padding: 0;
  list-style: none;
}

.row-list > li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3) var(--s4);
  align-items: center;
  padding-block: var(--s4);
}

.row-list > li + li {
  border-top: 2px solid var(--line);
}

.row-list-text {
  display: grid;
  flex: 1 1 12rem;
  gap: var(--s1);
  min-width: 0;
}

.row-list-title {
  font-weight: var(--weight-medium);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

/* Inline, so the badge stays with the last word of a name that wraps. */
.row-list-title .verification-badge {
  margin-left: var(--s2);
  vertical-align: middle;
}

.row-list-meta {
  color: var(--muted);
  font-size: var(--t-sm);
}

/* From renderRowMeta. Each part brings the dot before it. The line starts one dot too far left
   and is cut off there, so the part that opens a line shows none. */
.row-list-parts {
  --dot-width: 1.25em;
  display: flex;
  flex-wrap: wrap;
  margin-left: calc(-1 * var(--dot-width));
  clip-path: inset(0 0 0 var(--dot-width));
}

.row-list-parts > span {
  position: relative;
  min-width: 0;
  padding-left: var(--dot-width);
}

.row-list-parts > span::before {
  position: absolute;
  left: 0;
  width: var(--dot-width);
  text-align: center;
  content: "\\00b7";
  content: "\\00b7" / "";
}

/* Application icons are 64x64 pixel art, so tiles use only its native or half size. */
.app-tile {
  flex: none;
  width: 4rem;
  height: 4rem;
  image-rendering: pixelated;
  clip-path: var(--pixel-clip);
}

.app-tile-monogram {
  display: grid;
  place-items: center;
  color: var(--text);
  font-size: 1.75rem;
  font-weight: var(--weight-strong);
  line-height: 1;
  background-color: var(--surface-raised);
  --edge: var(--line);
  ${pixelFrame}
}

.app-tile-small {
  width: 2rem;
  height: 2rem;
  font-size: 0.9375rem;
}

@media (forced-colors: active) {
  .app-tile-monogram {
    border: 2px solid CanvasText;
  }
}

/* Sidebar beside one content column. Below 58rem it becomes a scrollable row of links. */
.side-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 15.5rem minmax(0, 1fr);
  gap: var(--s7);
  padding-block: var(--s6) var(--s7);
}

.side-nav {
  position: sticky;
  top: var(--s5);
  display: grid;
  gap: var(--s5);
  align-self: start;
  font-size: var(--t-sm);
}

.side-nav-heading {
  padding: 0 var(--s3) var(--s2);
  color: var(--muted);
  font-size: var(--t-xs);
}

/* With a tile the heading names the one thing its links belong to. */
.side-nav-heading:has(.app-tile) {
  display: flex;
  gap: var(--s3);
  align-items: center;
  color: var(--text);
  font-weight: var(--weight-strong);
  line-height: 1.4;
  font-size: var(--t-base);
}

/* The icon set has only the arrow that points forward. */
.side-nav-back {
  transform: scaleX(-1);
}

.side-nav ul {
  padding: 0;
  list-style: none;
}

.side-nav a {
  position: relative;
  display: flex;
  gap: var(--s2);
  align-items: center;
  min-height: 2.25rem;
  padding: var(--s1) var(--s3);
  color: var(--muted);
  font-weight: var(--weight-medium);
  text-decoration: none;
  clip-path: var(--pixel-clip);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

.side-nav a:hover {
  color: var(--text);
  background: ${pixelDither('var(--surface-raised)')};
}

.side-nav a[aria-current] {
  color: var(--text);
  background: var(--surface-raised);
}

.side-nav-count {
  padding-inline: var(--s2);
  margin-left: auto;
  color: var(--text);
  background: var(--line);
  clip-path: var(--pixel-clip);
}

@media (max-width: 58rem) {
  /* Anchors and focused controls stop below the sticky row. */
  html:has(.side-nav) {
    scroll-padding-top: calc(var(--control-height) + var(--s2));
  }

  .side-layout {
    display: block;
    padding-block: 0 var(--s6);
  }

  .side-nav {
    top: 0;
    z-index: 2;
    display: flex;
    gap: 0;
    padding-inline: calc(var(--gutter) - var(--s3));
    margin-inline: calc(-1 * var(--gutter));
    margin-bottom: var(--s5);
    overflow-x: auto;
    /* Makes the middle of the row the only place for a focused link. Without this, browsers
       leave a link that is cut off at an edge where it is. */
    scroll-padding-inline: 50%;
    scrollbar-width: none;
    background: var(--bg);
    border-block: 2px solid var(--line);
  }

  .side-nav::-webkit-scrollbar {
    display: none;
  }

  .side-nav-heading,
  .side-nav-heading:has(.app-tile) {
    display: none;
  }

  .side-nav ul {
    display: flex;
  }

  .side-nav-group + .side-nav-group {
    border-left: 2px solid var(--line);
  }

  .side-nav a {
    min-height: var(--control-height);
    white-space: nowrap;
  }

  /* The way back never scrolls out of view: browsers do not bring a link that is partly
     visible into view when it gets the focus. */
  .side-nav-group:has(.side-nav-back) {
    position: sticky;
    left: 0;
    z-index: 1;
    background: var(--bg);
  }

  /* The row clips whatever leaves it, so the focus ring is drawn inside the link. */
  .side-nav a:focus-visible {
    outline-offset: -2px;
  }

  /* Without a script the row would always open at its first link. Where this property is
     unknown, that is still what happens. */
  .side-nav a[aria-current] {
    background: transparent;
    scroll-initial-target: nearest;
  }

  .side-nav a[aria-current]::before {
    position: absolute;
    inset: auto 0 0;
    border-bottom: 2px solid var(--accent);
    content: "";
  }
}

/* The arrow alone leaves room for every page of an application on a phone. */
@media (max-width: 30rem) {
  .side-nav-back-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
`;
