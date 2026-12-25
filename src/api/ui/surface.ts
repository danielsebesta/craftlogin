/** For renderMessageCard, which is the card of every page that reports or asks one thing. */
export const messageCardStyles = `
.consent-card {
  display: grid;
  gap: var(--s5);
}

.consent-title {
  display: grid;
  gap: var(--s3);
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
  margin-inline: auto;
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

/* Closing bar of the card. The main action comes first in the markup, so it is drawn from the
   right on wide screens and on top on phones. */
.consent-actions {
  display: flex;
  flex-direction: row-reverse;
  flex-wrap: wrap;
  gap: var(--s3);
  align-items: center;
  justify-content: space-between;
  padding: var(--s4) var(--panel-padding);
  margin: 0 calc(-1 * var(--panel-padding)) calc(-1 * var(--panel-padding));
  background: var(--bg);
}

.consent-actions > .button:only-child {
  flex: 1;
}

/* What the question on the card is about, one icon row each. */
.message-facts {
  display: grid;
  gap: var(--s3);
  padding: 0;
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
  .consent-card {
    gap: var(--s4);
  }

  .consent-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .consent-actions .button {
    width: 100%;
  }
}
`;

export const signInSurfaceStyles = `${messageCardStyles}
.signin {
  padding-block: var(--s5) var(--s6);
}

.consent-actions > .signin-cancel {
  margin-right: auto;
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

/* Five squares. Firefox draws them too thin with a repeating gradient. */
.signin-connector {
  width: 3.25rem;
  height: 0.25rem;
  background: linear-gradient(to right, var(--line-strong) 0.25rem, transparent 0.25rem) 0 0 /
    0.75rem 100%;
}

@media (forced-colors: active) {
  .signin-connector {
    background-image: linear-gradient(to right, CanvasText 0.25rem, transparent 0.25rem);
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
  color: var(--line-strong);
  outline: 2px solid var(--line-strong);
  outline-offset: -2px;
}

.signin-prefix,
.signin-owner {
  color: var(--muted);
}

.signin-owner {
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
  font-size: var(--t-base);
}

.signin-receives .list-icon {
  color: var(--accent);
}

.signin-never .list-icon,
.signin-facts .list-icon {
  color: var(--muted);
}

.signin-details,
.signin-facts {
  color: var(--muted);
  font-size: var(--t-sm);
}

.signin-details summary {
  display: flex;
  gap: var(--s3);
  align-items: center;
  min-height: 1.5rem;
  cursor: pointer;
  list-style: none;
}

.signin-details summary::-webkit-details-marker {
  display: none;
}

.signin-details summary::before {
  width: 1.5rem;
  color: var(--muted);
  font-family: var(--font-mono);
  text-align: center;
  content: "+";
  content: "+" / "";
}

.signin-details[open] summary::before {
  content: "\\2212";
  content: "\\2212" / "";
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

.signin-facts {
  gap: var(--s1);
}

.signin-facts code {
  color: var(--text);
  font-weight: 700;
}

.signin-fact-warning,
.signin-fact-warning .list-icon {
  color: var(--text);
}

/* The question, the player it asks about, then the way out of the wrong account. */
.signin-identity {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: var(--s3);
  align-items: center;
}

.signin-identity h2 {
  font-size: var(--t-base);
}

.signin-player {
  grid-column: 1 / -1;
  font-size: var(--t-lg);
  font-weight: 700;
}

/* Drawn beside the question, although it comes after the name in the markup. */
.signin-identity form {
  grid-area: 1 / 2;
}

.signin-switch {
  min-height: 2rem;
  padding: 0;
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

.signin-code {
  font-family: var(--font-mono);
  font-size: var(--t-xl);
  line-height: 1.25;
  letter-spacing: 0.25em;
  text-align: center;
}

.signin-methods legend {
  margin-bottom: var(--s3);
  font-size: var(--t-lg);
  font-weight: 700;
}

.method-item {
  background: var(--bg);
  border: 1px solid var(--line);
}

.method-item + .method-item {
  margin-top: var(--s2);
}

.method-option {
  display: flex;
  gap: var(--s3);
  align-items: center;
  min-width: 0;
  padding: var(--s3);
  cursor: pointer;
}

.method-option::after {
  color: var(--muted);
  font-family: var(--font-mono);
  content: "+";
  content: "+" / "";
}

.method-option:hover {
  background: var(--surface);
}

.method-option:has(input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}

.method-option-text {
  display: grid;
  flex: 1;
  min-width: 0;
}

.method-option small {
  color: var(--muted);
  font-size: var(--t-xs);
}

.method-item:has(input:checked) {
  border-color: var(--control);
}

.method-item:has(input:checked) .method-option::after {
  content: "\\2212";
  content: "\\2212" / "";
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

.method-item .method-panel {
  padding: var(--s1) var(--s3) var(--s4);
}

.signin-address-row {
  display: grid;
  gap: var(--s2);
}

/* No grid or flex box: Firefox would put the text before and after <wbr> on lines of their own.
   The padding makes one line as high as a control. */
.signin-address {
  display: block;
  padding: calc((var(--control-height) - 1.2em) / 2 - 2px) var(--s3);
  text-align: center;
  color: var(--text);
  background: var(--surface);
  border: 2px solid var(--line-strong);
  font-size: var(--t-base);
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
  user-select: all;
}

.method-panel .steps {
  padding-left: var(--s6);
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
  gap: var(--s2);
  align-items: baseline;
  color: var(--muted);
  transition: color var(--motion-duration) ease-out;
}

.signin-status::before {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  content: "";
  border: 2px solid var(--line-strong);
}

.signin-status[data-state="pending"]::before {
  background: var(--accent);
  border-color: var(--accent);
}

.signin-status[data-state="verified"] {
  color: var(--accent);
}

.signin-status[data-state="verified"]::before {
  background: var(--accent);
  border-color: var(--accent);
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
  border-color: var(--danger);
}

@media (prefers-reduced-motion: no-preference) {
  .signin-status[data-state="pending"]::before {
    animation: signin-pulse 1.6s ease-in-out infinite;
  }
}

@keyframes signin-pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.25;
  }
}

/* A laptop shows the confirmation of an application with a long name on one screen. */
@media (max-height: 60rem) {
  .consent-card {
    gap: var(--s4);
  }
}

@media (max-width: 40rem) {
  .signin {
    padding-block: var(--s2) var(--s5);
  }

  /* Keeps Continue on a 390x844 screen for a long name, a long host and a wrong code. */
  .consent-card:has(.signin-head) {
    gap: var(--s3);
  }

  .signin-receives,
  .method-panel {
    font-size: var(--t-sm);
  }

  .method-option {
    column-gap: var(--s2);
  }

  .method-single h2 {
    font-size: var(--t-base);
  }

  .consent-actions > .signin-cancel {
    margin-right: 0;
  }
}

/* Too narrow for the question and the way out on one line. */
@media (max-width: 23rem) {
  .signin-identity form {
    grid-area: auto / 1 / auto / -1;
  }
}
`;
