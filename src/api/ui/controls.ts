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
  background: var(--button-bg);
  border: 2px solid var(--button-border);
  border-radius: 0;
  cursor: pointer;
  transition:
    background-color var(--motion-duration) ease-out,
    border-color var(--motion-duration) ease-out,
    color var(--motion-duration) ease-out;
}

.button:where(:not(:disabled, [aria-disabled="true"])):hover {
  color: var(--button-hover-ink);
  background: var(--button-hover-bg);
  border-color: var(--button-hover-border);
}

.button:where(:not(:disabled, [aria-disabled="true"])):active {
  color: var(--button-hover-ink);
  background: var(--button-active-bg);
  border-color: var(--button-hover-border);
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
  font-weight: 700;
}

.field-hint {
  color: var(--muted);
  font-size: var(--t-xs);
}

.field-error {
  color: var(--danger-strong);
  font-size: var(--t-xs);
  font-weight: 700;
}

fieldset {
  padding: 0;
  margin: 0;
  min-inline-size: 0;
  border: 0;
}

legend {
  padding: 0;
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"])),
select,
textarea {
  width: 100%;
  min-height: var(--control-height);
  padding: 0.5rem 0.75rem;
  color: var(--text);
  background: var(--surface);
  border: 2px solid var(--line-strong);
  border-radius: 0;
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
  border-color: var(--accent);
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"])):focus-visible,
select:focus-visible,
textarea:focus-visible {
  border-color: var(--accent);
}

input:where(:not([type="radio"], [type="checkbox"], [type="hidden"]))[aria-invalid="true"],
select[aria-invalid="true"],
textarea[aria-invalid="true"] {
  border-color: var(--danger);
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
  border: 1px solid var(--line-strong);
  cursor: pointer;
}

.choice:hover {
  border-color: var(--control);
}

.choice input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  margin: 0.25rem 0 0;
  accent-color: var(--accent);
}

.choice:has(input:checked) {
  background: var(--surface);
  border-color: var(--control);
}

.choice-title {
  display: block;
  font-weight: 700;
}

.choice-hint {
  display: block;
  color: var(--muted);
  font-size: var(--t-xs);
}

.table {
  width: 100%;
  font-size: var(--t-sm);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-collapse: collapse;
}

.table :where(th, td) {
  padding: var(--s3);
  text-align: left;
  vertical-align: top;
  border-bottom: 1px solid var(--line);
}

.table thead th {
  color: var(--muted);
  font-size: var(--t-xs);
  border-bottom: 1px solid var(--line-strong);
}

.table code {
  overflow-wrap: anywhere;
}

.notice {
  padding: var(--s3) var(--s4);
  background: var(--surface);
  border: 1px solid var(--line);
}

.notice-error {
  color: var(--danger-strong);
  border-color: var(--danger);
}

.verification-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  cursor: help;
}

/* Stepped orthogonal polygon keeps the pixel aesthetic in a circular silhouette. */
.verification-badge-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  color: var(--muted);
  background: var(--surface);
  border: 0;
  border-radius: 0;
  clip-path: polygon(
    30% 0%, 70% 0%,
    70% 10%, 80% 10%,
    80% 20%, 90% 20%,
    90% 30%, 100% 30%,
    100% 70%,
    90% 70%, 90% 80%,
    80% 80%, 80% 90%,
    70% 90%, 70% 100%,
    30% 100%,
    30% 90%, 20% 90%,
    20% 80%, 10% 80%,
    10% 70%, 0% 70%,
    0% 30%,
    10% 30%, 10% 20%,
    20% 20%, 20% 10%,
    30% 10%
  );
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

/* Forced colors drop the fill, so a border has to draw the shape. The clip would cut it away. */
@media (forced-colors: active) {
  .verification-badge-dot,
  .verification-badge-verified .verification-badge-dot {
    color: CanvasText;
    background: Canvas;
    border: 1px solid CanvasText;
    clip-path: none;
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
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 0;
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
  background: var(--surface);
  border: 1px solid var(--line);
}

.card-flush {
  padding: 0;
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
  font-weight: 700;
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
  border-top: 1px solid var(--line);
}

.row-list-text {
  display: grid;
  flex: 1 1 12rem;
  gap: var(--s1);
  min-width: 0;
}

.row-list-title {
  font-weight: 700;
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
}

.app-tile-monogram {
  display: grid;
  place-items: center;
  color: var(--text);
  font-size: 2.25rem;
  font-weight: 700;
  line-height: 1;
  background: var(--line);
}

.app-tile-small {
  width: 2rem;
  height: 2rem;
  font-size: 1.125rem;
}

@media (forced-colors: active) {
  .app-tile-monogram {
    border: 1px solid CanvasText;
  }
}

/* Sidebar beside one content column. Below 58rem it becomes a scrollable row of links. */
.side-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 14rem minmax(0, 1fr);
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
  font-size: var(--t-sm);
  font-weight: 700;
  line-height: 1.4;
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
  text-decoration: none;
}

.side-nav a:hover {
  color: var(--text);
}

.side-nav a[aria-current] {
  color: var(--text);
  background: var(--surface);
}

.side-nav a[aria-current]::before {
  position: absolute;
  inset: 0 auto 0 0;
  border-left: 2px solid var(--accent);
  content: "";
}

.side-nav-count {
  padding-inline: var(--s2);
  margin-left: auto;
  color: var(--text);
  background: var(--line);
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
    border-block: 1px solid var(--line);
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
    border-left: 1px solid var(--line);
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
    inset: auto 0 0;
    border-bottom: 2px solid var(--accent);
    border-left: 0;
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
