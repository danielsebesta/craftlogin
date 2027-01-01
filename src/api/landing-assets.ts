import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { islandStyles, pictureRoute, STARS_PICTURE } from './ui/backdrop.js';
import { pixelFrame, pixelFrameTop } from './ui/pixel.js';

const landingPageStyles = `
/* The stars lie under the header, above the background of the body. */
body {
  position: relative;
  isolation: isolate;
}

body::before {
  position: absolute;
  inset: 0 0 auto;
  z-index: -1;
  height: 52rem;
  content: "";
  background: url("${pictureRoute(STARS_PICTURE.file)}") 0 0 / 32rem 32rem;
  image-rendering: pixelated;
  mask-image: linear-gradient(to bottom, black 70%, transparent);
  pointer-events: none;
}

.landing-hero {
  position: relative;
  overflow: hidden;
}

.landing-hero-copy {
  display: grid;
  gap: var(--s5);
  justify-items: start;
  padding-block: var(--s6) var(--s5);
}

/* An island in the void, like the world that a player joins to sign in. */
.landing-scene {
  --voxel: min(1.9px, 0.44vw);
  position: relative;
  margin-inline: auto;
}
${islandStyles('.landing-scene')}
.landing-hero h1 {
  font-size: var(--t-3xl);
  line-height: 1.08;
}

.landing-hero .button-secondary {
  --button-bg: var(--bg);
}

.landing-lead {
  max-width: 34rem;
  color: var(--muted);
  font-size: var(--t-lg);
}

.landing-requirement {
  max-width: 34rem;
  color: var(--muted);
  font-size: var(--t-sm);
}

.landing-section {
  padding-block: var(--s6);
}

.section-head {
  display: grid;
  gap: var(--s3);
  justify-items: start;
  max-width: 40rem;
  margin-bottom: var(--s5);
}

.section-head h2 {
  font-size: var(--t-2xl);
  line-height: 1.15;
}

.section-head p {
  color: var(--muted);
}

/* Short texts side by side. One line above each ties them to the section they belong to. */
.column-list {
  display: grid;
  gap: var(--s4);
  padding: 0;
  list-style: none;
}

.column-list li {
  padding-top: var(--s3);
  border-top: 2px solid var(--line);
}

.column-list p,
.start-steps p {
  margin-top: var(--s1);
  color: var(--muted);
}

/* The windows and the first steps are both sequences, so they share a counter. */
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
  width: 1.75rem;
  height: 1.75rem;
  font-family: var(--font-pixel-mono);
  font-size: var(--t-lg);
  line-height: 1;
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
  content: counter(step);
}

.handoff {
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

/* The windows are pictures, so nothing in them reacts. */
.demo-window {
  height: 100%;
  pointer-events: none;
}

.demo-browser,
.demo-game {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.demo-browser {
  position: relative;
  background-color: var(--surface);
  --edge: var(--line);
  ${pixelFrame}
}

.demo-browser::after {
  ${pixelFrameTop}
}

.demo-bar {
  padding: var(--s2);
  background: var(--surface-raised);
  border-bottom: 2px solid var(--line);
}

.demo-address {
  display: flex;
  gap: var(--s2);
  align-items: center;
  justify-content: center;
  padding: var(--s1) var(--s3);
  color: var(--muted);
  font-size: var(--t-xs);
  background: var(--bg);
}

.demo-address .ui-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.demo-body {
  display: grid;
  flex: 1;
  gap: var(--s1);
  align-content: center;
  justify-items: center;
  padding: var(--s6) var(--s3);
  text-align: center;
}

/* Grayscale plus extreme contrast thresholds the stone logo to pure black and white. */
.demo-body .button img {
  width: 1.5rem;
  height: 1.5rem;
  filter: grayscale(1) contrast(100);
}

.demo-body .button {
  margin-top: var(--s4);
  padding-inline: var(--s3);
}

.demo-title {
  font-size: var(--t-xl);
  font-weight: var(--weight-strong);
  font-family: var(--font-pixel);
}

.demo-muted {
  color: var(--muted);
}

/* The one picture of the game, with its square corners and a bevelled button. The fonts
   draw nine cells per em, so 1.125rem keeps their pixels whole. */
.demo-game {
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
  background: var(--surface-raised);
  border: 2px solid var(--line-strong);
}

.demo-join {
  display: grid;
  gap: var(--s2) var(--s3);
  padding: var(--s4);
}

.demo-game-title {
  margin-bottom: var(--s2);
  text-align: center;
}

.demo-field {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: var(--control-height);
  padding-inline: var(--s3);
  overflow: hidden;
  font-family: var(--font-pixel-mono);
  background: var(--bg);
  border: 2px solid var(--muted);
}

.demo-typed {
  flex: none;
  overflow: hidden;
  white-space: nowrap;
}

.demo-game-button {
  display: grid;
  place-items: center;
  min-height: 2.5rem;
  margin-top: var(--s1);
  padding-inline: var(--s4);
  background: var(--line);
  border: 2px solid;
  border-color: var(--line-strong) var(--bg) var(--bg) var(--line-strong);
  outline: 2px solid var(--bg);
  outline-offset: -4px;
}

.demo-kick {
  gap: var(--s2);
  padding-block: var(--s4);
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
  margin-bottom: var(--s3);
  image-rendering: pixelated;
}

.player-verified {
  display: inline-flex;
  gap: var(--s1);
  align-items: center;
  color: var(--accent);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

@media (max-width: 39.99rem) {
  /* The first window only repeats its own text. */
  .handoff-step:first-child .handoff-visual {
    display: none;
  }

  /* The whole address has to fit on the smallest phones. */
  .demo-field {
    padding-inline: var(--s2);
    font-size: var(--t-sm);
  }

  .demo-result {
    grid-template-columns: auto auto;
    gap: 0 var(--s4);
    justify-content: center;
    justify-items: start;
  }

  .demo-player {
    grid-row: span 2;
    margin-bottom: 0;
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

  .section-head h2 {
    font-size: var(--t-3xl);
  }

  .section-head p {
    font-size: var(--t-lg);
  }
}

@media (min-width: 40rem) and (max-width: 63.99rem) {
  .handoff-step {
    grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
    column-gap: var(--s6);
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
  /* The scene starts at the middle of the page, so it never lies under the text. */
  .landing-scene {
    --voxel: 2.3px;
    position: absolute;
    top: 1rem;
    left: 52%;
    margin: 0;
  }

  .landing-hero-copy {
    align-content: center;
    min-height: 36rem;
    padding-block: var(--s6) var(--s8);
  }

  .landing-hero h1 {
    max-width: 36rem;
  }

  .landing-section {
    padding-block: var(--s7);
  }

  .section-head {
    margin-bottom: var(--s6);
  }

  .landing-split {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: var(--s7);
    align-items: start;
  }

  .landing-split > .section-head {
    margin-bottom: 0;
  }

  /* Subgrid rows keep all three windows the same height and their captions aligned; each
     step spans the shared window and caption rows. */
  .handoff {
    --handoff-gap: var(--s6);
    grid-template-columns: minmax(0, 6fr) minmax(0, 8fr) minmax(0, 6fr);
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
  .landing-hero h1 {
    max-width: 42rem;
    font-size: var(--t-5xl);
  }


  .handoff {
    --handoff-gap: var(--s7);
  }
}

@media (min-width: 84rem) {
  .landing-scene {
    --voxel: 3.25px;
    top: 0.25rem;
    left: calc(50% - 1.5rem);
  }

  .landing-hero-copy {
    min-height: 46rem;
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

/* Forced colors drops the painted squares and lets the text stand on the plain page. */
@media (forced-colors: active) {
  .kick-code {
    background-image: linear-gradient(to right, CanvasText 0.75em, transparent 0.75em);
    forced-color-adjust: none;
  }

  .landing-scene,
  body::before {
    display: none;
  }
}

/* The same words twice: only the second author is known. */
.proof {
  display: grid;
  gap: var(--s4);
}

.proof-side {
  display: grid;
  gap: var(--s3);
}

.proof-side + .proof-side {
  padding-top: var(--s4);
  border-top: 2px solid var(--line);
}

.proof-side h3 {
  font-family: var(--font-sans);
  color: var(--muted);
  font-size: var(--t-sm);
  font-weight: var(--weight-medium);
}

.proof-comment {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s4);
  align-items: center;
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

.landing-split + .column-list {
  margin-top: var(--s6);
}

/* The claims read as the JSON an application gets, with a plain sentence under every line. */
.payload {
  display: grid;
  gap: var(--s3);
  background-color: var(--bg);
}

.payload dl {
  display: grid;
  gap: var(--s4);
  padding-left: var(--s5);
}

.payload-brace,
.payload code {
  font-family: var(--font-mono);
  font-size: var(--t-sm);
}

.payload-brace,
.payload .tok-key {
  color: var(--muted);
}

.payload-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: var(--s4);
  align-items: center;
}

.payload-row dd {
  grid-column: 1;
  color: var(--muted);
  font-size: var(--t-sm);
}

.payload-row .payload-picture {
  grid-row: 1 / 3;
  grid-column: 2;
}

.payload-picture img {
  width: 3rem;
  height: 3rem;
  image-rendering: pixelated;
}

/* The lookup on one side and its result on the other. */
.bench {
  display: grid;
}

.bench-intro {
  display: grid;
  gap: var(--s5);
  align-content: space-between;
  padding: var(--panel-padding);
}

.bench-intro .section-head {
  margin-bottom: 0;
}

/* Display heights stay on exact skin-texel multiples so the pixelated scaling never blurs a
   texel edge. */
.bench-stage {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s4) var(--s2);
  align-content: center;
  padding: var(--panel-padding);
  background: var(--bg);
  border-top: 2px solid var(--line);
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

@media (min-width: 64rem) {
  .bench {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .bench-intro {
    padding: var(--s6);
  }

  .bench-stage {
    border-top: 0;
    border-left: 2px solid var(--line);
  }
}

/* The lookup reads like the real endpoint: the path prefix is fixed chrome around a
   borderless input, and the whole box takes the focus ring. */
.bench-form {
  display: grid;
  gap: var(--s2);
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
  min-width: 0;
  padding-left: 0.75rem;
  font-family: var(--font-mono);
  font-size: var(--t-sm);
  background-color: var(--bg);
  --edge: var(--line-strong);
  ${pixelFrame}
}

.bench-field:hover {
  --edge: var(--accent);
}

.bench-field:has(:focus-visible) {
  clip-path: none;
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
  min-height: calc(var(--control-height) - 2px);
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
  gap: var(--s6);
}

.ledger-list {
  padding: 0;
  margin-top: var(--s3);
  list-style: none;
}

.ledger-list li {
  display: flex;
  gap: var(--s3);
  align-items: center;
  padding-block: var(--s2);
  border-top: 2px solid var(--line);
}

.ledger-icon {
  color: var(--muted);
}

@media (min-width: 40rem) {
  .ledger {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.start-band {
  display: grid;
  gap: var(--s5);
}

.start-band .section-head {
  margin-bottom: 0;
}

.start-steps {
  display: grid;
  gap: var(--s4);
  padding: 0;
  list-style: none;
}

/* The text lines up with the title, behind the number. */
.start-steps p {
  padding-left: calc(1.75rem + var(--s3));
}

.agent {
  display: grid;
  gap: var(--s2);
  padding-top: var(--s5);
  border-top: 2px solid var(--line);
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

/* The steps run beside the heading and its buttons. */
@media (min-width: 64rem) {
  .start-band {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto 1fr;
    gap: var(--s5) var(--s7);
    padding: var(--s6);
  }

  .start-steps {
    grid-row: span 2;
    grid-column: 2;
  }

  .start-band > .landing-actions {
    align-self: start;
  }

  .agent {
    grid-column: 1 / -1;
  }
}

/* Two equal buttons: side by side where both labels fit on one line, stacked otherwise. */
@media (max-width: 39.99rem) {
  .landing-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    justify-self: stretch;
  }

  .landing-hero .landing-actions .button-icon {
    display: none;
  }
}
`;

export const landingStyles = `${uiBaseStyles}${uiControlStyles}${landingPageStyles}`;
