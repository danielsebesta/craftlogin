import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';

const landingPageStyles = `
.landing-hero {
  display: grid;
  gap: var(--s6);
  padding-block: var(--s6) var(--s7);
}

.landing-hero-head {
  display: grid;
  gap: var(--s5);
  justify-items: center;
  text-align: center;
}

.landing-hero h1 {
  font-size: var(--t-3xl);
  line-height: 1.1;
}

.landing-lead {
  max-width: 42rem;
  color: var(--muted);
}

.landing-requirement {
  color: var(--muted);
  text-align: center;
}

.landing-section {
  padding-block: var(--s6);
}

.section-head {
  display: grid;
  gap: var(--s3);
  justify-items: start;
  max-width: 44rem;
  margin-bottom: var(--s5);
}

.section-head h2 {
  font-size: var(--t-xl);
}

.section-head p {
  color: var(--muted);
}

/* Short texts side by side, without boxes or lines around them. */
.column-list {
  display: grid;
  gap: var(--s5);
  padding: 0;
  list-style: none;
}

.column-list p {
  margin-top: var(--s1);
  color: var(--muted);
}

/* The hero windows and the first steps are both sequences, so they share a counter badge. */
.handoff,
.start-steps {
  counter-reset: step;
}

.handoff-step h3,
.start-steps h3 {
  display: flex;
  gap: var(--s3);
  align-items: center;
  counter-increment: step;
}

.handoff-step h3::before,
.start-steps h3::before {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--t-xs);
  line-height: 1;
  border: 2px solid var(--line-strong);
  content: counter(step);
}

.handoff {
  --notch: 4px;
  --notched: polygon(
    var(--notch) 0,
    calc(100% - var(--notch)) 0,
    calc(100% - var(--notch)) var(--notch),
    100% var(--notch),
    100% calc(100% - var(--notch)),
    calc(100% - var(--notch)) calc(100% - var(--notch)),
    calc(100% - var(--notch)) 100%,
    var(--notch) 100%,
    var(--notch) calc(100% - var(--notch)),
    0 calc(100% - var(--notch)),
    0 var(--notch),
    var(--notch) var(--notch)
  );
  display: grid;
  gap: var(--s6);
  padding: 0;
  list-style: none;
}

.handoff-step {
  display: grid;
  gap: var(--s4);
  min-width: 0;
}

.handoff-copy p {
  margin-top: var(--s2);
  color: var(--muted);
}

.handoff-visual {
  position: relative;
  min-width: 0;
}

.handoff-arrow {
  display: none;
}

/* Pixel-notched window frames echo the Minecraft GUI tooltip border: a 2px line-strong
   shell around a clipped inner panel. The windows are pictures, so nothing in them reacts. */
.demo-window {
  height: 100%;
  padding: 2px;
  pointer-events: none;
  background: var(--line-strong);
  clip-path: var(--notched);
}

.demo-window-inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--surface);
  clip-path: var(--notched);
}

.demo-bar {
  display: flex;
  gap: var(--s2);
  align-items: center;
  padding: var(--s2) var(--s3);
  color: var(--muted);
  font-size: var(--t-xs);
  border-bottom: 2px solid var(--line-strong);
}

.demo-body {
  display: grid;
  flex: 1;
  gap: var(--s2);
  align-content: center;
  justify-items: center;
  padding: var(--s4) var(--s3);
  text-align: center;
}

/* Grayscale plus extreme contrast thresholds the stone logo to pure black and white. */
.demo-body .button img {
  width: 1.5rem;
  height: 1.5rem;
  filter: grayscale(1) contrast(100);
}

.demo-body .button {
  margin-top: var(--s3);
}

.demo-title {
  font-size: var(--t-lg);
  font-weight: 700;
}

.demo-muted {
  color: var(--muted);
}

.demo-join {
  display: grid;
  gap: var(--s2);
  padding: var(--s3) var(--s4) var(--s4);
}

.demo-join .demo-muted {
  font-size: var(--t-xs);
}

/* Shown only where the whole address fits beside it. */
.demo-join .button {
  display: none;
}

.demo-field {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: var(--control-height);
  padding-inline: var(--s3);
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: var(--t-sm);
  background: var(--bg);
  border: 2px solid var(--line-strong);
}

.demo-typed {
  flex: none;
  overflow: hidden;
  white-space: nowrap;
}

.demo-kick {
  gap: var(--s3);
  background: var(--bg);
  border-top: 2px solid var(--line-strong);
}

/* Six squares, as many as the code has characters. Firefox draws a repeating gradient with hard
   stops as thin strokes, so a plain gradient repeats through its size. */
.kick-code {
  display: inline-block;
  width: 5.75em;
  height: 0.75em;
  margin-inline: 0.25em;
  background: linear-gradient(to right, var(--text) 0.75em, transparent 0.75em) 0 0 / 1em 100%;
}

.demo-player {
  width: 6rem;
  height: 6rem;
  image-rendering: pixelated;
}

.player-verified {
  display: inline-flex;
  gap: var(--s1);
  align-items: center;
  color: var(--accent);
}

@media (max-width: 39.99rem) {
  /* The first window only repeats its own text, and the join has to be on the first screen. */
  .handoff-step:first-child .handoff-visual {
    display: none;
  }

  .demo-result {
    grid-template-columns: auto auto;
    gap: 0 var(--s4);
    justify-content: center;
    justify-items: start;
  }

  .demo-player {
    grid-row: span 2;
  }

  .demo-result .demo-title {
    align-self: end;
  }

  .demo-result .player-verified {
    align-self: start;
  }
}

@media (min-width: 40rem) {
  .landing-hero h1 {
    font-size: var(--t-4xl);
  }

  .landing-lead {
    font-size: var(--t-lg);
  }

  .section-head h2 {
    font-size: var(--t-2xl);
  }
}

@media (min-width: 40rem) and (max-width: 63.99rem) {
  .handoff-step {
    grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
    column-gap: var(--s5);
    align-items: center;
  }
}

@media (min-width: 48rem) {
  .column-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--s6);
  }
}

@media (min-width: 64rem) {
  .landing-hero {
    gap: var(--s7);
    padding-block: var(--s7);
  }

  .landing-hero h1 {
    font-size: var(--t-5xl);
  }

  .landing-section {
    padding-block: var(--s7);
  }

  .landing-split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: var(--s7);
    align-items: start;
  }

  /* Subgrid rows keep all three windows the same height and their captions aligned; each
     step spans the shared window and caption rows. */
  .handoff {
    --handoff-gap: var(--s6);
    grid-template-columns: minmax(0, 5fr) minmax(0, 8fr) minmax(0, 5fr);
    column-gap: var(--handoff-gap);
    row-gap: var(--s4);
  }

  .handoff-step {
    grid-row: span 2;
    grid-template-rows: subgrid;
  }

  /* The arrow rides the shared column gap, centered on the window edge. */
  .handoff-arrow {
    display: block;
    position: absolute;
    top: 50%;
    left: calc((var(--handoff-gap) + 1.5rem) / -2);
    color: var(--muted);
    transform: translateY(-50%);
  }
}

/* Between these widths the side windows are narrower than the button with its logo. */
@media (min-width: 64rem) and (max-width: 71.99rem) {
  .demo-body .button img {
    display: none;
  }
}

@media (min-width: 72rem) {
  .handoff {
    --handoff-gap: var(--s7);
  }

  .demo-join {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .demo-join .demo-muted {
    grid-column: 1 / -1;
  }

  .demo-join .button {
    display: inline-flex;
  }
}

/* The one animated moment: the address is typed, then the kick arrives, then the player is
   signed in. It exists only when motion is allowed and settles on the state shown without it. */
@media (prefers-reduced-motion: no-preference) {
  .demo-typed {
    animation: demo-typing 0.7s steps(23) 0.2s backwards;
  }

  .demo-kick > p {
    animation: demo-appear 0.3s steps(3) 1.1s backwards;
  }

  .demo-result > * {
    animation: demo-appear 0.3s steps(3) 1.7s backwards;
  }
}

@keyframes demo-typing {
  from {
    width: 0;
  }

  to {
    width: 23ch;
  }
}

@keyframes demo-appear {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

/* Forced colors drops the clip-path art and the painted squares, so both get real colors. */
@media (forced-colors: active) {
  .demo-window {
    padding: 0;
    clip-path: none;
  }

  .demo-window-inner {
    border: 2px solid CanvasText;
    clip-path: none;
  }

  .kick-code {
    background-image: linear-gradient(to right, CanvasText 0.75em, transparent 0.75em);
    forced-color-adjust: none;
  }
}

/* The same words twice: only the second author is known. */
.proof {
  display: grid;
  gap: var(--s5);
}

.proof-side {
  display: grid;
  gap: var(--s4);
  align-content: start;
}

.proof-side h3 {
  color: var(--muted);
  font-weight: 400;
}

.proof-comment {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s4);
  align-items: start;
}

.player-face,
.proof-unknown {
  width: 3rem;
  height: 3rem;
}

.player-face {
  image-rendering: pixelated;
}

.proof-unknown {
  display: grid;
  place-items: center;
  color: var(--muted);
  background: var(--line);
}

.proof-author {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--s4);
}

.proof-unverified {
  color: var(--muted);
}

.proof + .column-list {
  margin-top: var(--s6);
}

@media (min-width: 48rem) {
  .proof {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0;
    padding: 0;
  }

  .proof-side {
    padding: var(--s5);
  }

  .proof-side + .proof-side {
    border-left: 1px solid var(--line);
  }
}

/* The claims read as the JSON an application gets, with a plain sentence under every line. */
.payload,
.payload code {
  font-family: var(--font-mono);
  font-size: var(--t-sm);
}

.payload dl {
  display: grid;
  gap: var(--s4);
  padding-block: var(--s2);
}

.payload-brace {
  color: var(--muted);
}

.payload .tok-key {
  color: var(--muted);
}

.payload-row {
  display: grid;
}

.payload-row dd {
  display: flex;
  gap: var(--s4);
  align-items: center;
  color: var(--muted);
  font-family: var(--font-sans);
  font-size: var(--t-base);
}

.payload-picture {
  flex: none;
  width: 4rem;
  height: 4rem;
  image-rendering: pixelated;
}

@media (min-width: 40rem) {
  .payload dl {
    padding-left: 2ch;
  }
}

@media (min-width: 72rem) {
  .payload-row {
    grid-template-columns: 46.5rem minmax(0, 1fr);
    gap: var(--s5);
    align-items: center;
  }
}

/* Display heights stay on exact skin-texel multiples so the pixelated scaling never blurs a
   texel edge. */
.bench-stage {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s4) 0;
  padding: var(--s5) var(--panel-padding);
  list-style: none;
}

/* Each cell anchors its render to the bottom, so every figure in a row shares a baseline and
   the labels line up. */
.bench-view {
  display: grid;
  gap: var(--s2);
  align-content: end;
  justify-items: center;
  min-width: 0;
}

.bench-view img {
  width: auto;
  max-width: 100%;
  image-rendering: pixelated;
}

.bench-view img[data-avatar-view="face"] {
  width: 4rem;
  height: 4rem;
}

.bench-view img[data-avatar-view="bust"] {
  width: 5rem;
  height: 5rem;
}

.bench-view img[data-avatar-view="body"],
.bench-view img[data-avatar-view="side"],
.bench-view img[data-avatar-view="back"] {
  height: 6rem;
  aspect-ratio: 9 / 16;
  object-fit: cover;
}

/* Wings spreads wider than a body crop allows, so it letterboxes inside the full column
   width, still anchored to the shared baseline. */
.bench-view img[data-avatar-view="wings"] {
  width: 100%;
  height: 6rem;
  object-fit: contain;
  object-position: bottom;
}

.bench-view code {
  color: var(--muted);
  font-size: var(--t-xs);
}

@media (min-width: 40rem) {
  .bench-stage {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .bench-view img[data-avatar-view="face"] {
    width: 5rem;
    height: 5rem;
  }

  .bench-view img[data-avatar-view="bust"] {
    width: 6rem;
    height: 6rem;
  }

  .bench-view img:is(
      [data-avatar-view="body"],
      [data-avatar-view="side"],
      [data-avatar-view="back"],
      [data-avatar-view="wings"]
    ) {
    height: 8rem;
  }
}

/* The lookup reads like the real endpoint: the path prefix is fixed chrome around a
   borderless input, and the whole box takes the focus ring. */
.bench-form {
  display: grid;
  gap: var(--s2);
  padding: var(--s4) var(--panel-padding);
  border-top: 1px solid var(--line);
}

.bench-url {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.bench-field {
  display: flex;
  flex: 1 1 14rem;
  align-items: stretch;
  padding-left: 0.75rem;
  font-family: var(--font-mono);
  font-size: var(--t-sm);
  background: var(--bg);
  border: 2px solid var(--line-strong);
}

.bench-field:hover {
  border-color: var(--accent);
}

.bench-field:has(:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.bench-path {
  display: flex;
  flex: none;
  align-items: center;
  color: var(--muted);
}

.bench-field input {
  flex: 1;
  min-width: 0;
  min-height: calc(var(--control-height) - 4px);
  padding: 0.5rem 0.75rem 0.5rem 0.25rem;
  font-family: var(--font-mono);
  background: transparent;
  border: 0;
}

.bench-field input:focus-visible {
  outline: none;
}

.bench-caption {
  color: var(--muted);
  font-size: var(--t-xs);
}

/* The ledger is the honest list: what CraftLogin stores vs never stores. */
.ledger {
  display: grid;
  gap: var(--s5);
}

.ledger-list {
  display: grid;
  gap: var(--s2);
  padding: 0;
  margin-top: var(--s3);
  list-style: none;
}

.ledger-list li {
  display: flex;
  gap: var(--s3);
  align-items: center;
}

.ledger-icon {
  color: var(--accent);
}

.ledger-never .ledger-icon {
  color: var(--danger);
}

@media (min-width: 40rem) {
  .ledger {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.start-steps + .landing-actions {
  margin-block: var(--s5);
}

.agent {
  display: grid;
  gap: var(--s4);
  padding-top: var(--s5);
  border-top: 1px solid var(--line);
}

.agent-head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3) var(--s5);
  align-items: center;
  justify-content: space-between;
}

.agent p {
  margin-top: var(--s1);
  color: var(--muted);
}

.agent summary {
  width: fit-content;
  min-height: var(--control-height);
  padding-block: var(--s2);
  cursor: pointer;
}

.agent summary:hover {
  color: var(--accent-strong);
}

.agent .code-block {
  font-size: var(--t-xs);
  white-space: pre-wrap;
  background: var(--bg);
}

@media (min-width: 64rem) {
  .start-band {
    padding: var(--s6);
  }
}

/* Two equal buttons: side by side where both labels fit on one line, stacked otherwise. */
@media (max-width: 39.99rem) {
  .landing-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    justify-self: stretch;
  }

  .landing-hero .landing-actions .button-icon {
    display: none;
  }
}
`;

export const landingStyles = `${uiBaseStyles}${uiControlStyles}${landingPageStyles}`;
