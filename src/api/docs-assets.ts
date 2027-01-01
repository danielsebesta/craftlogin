import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { readingStyles } from './ui/reading.js';

const docsPageStyles = `
html {
  scroll-padding-top: var(--s5);
}

@media (prefers-reduced-motion: no-preference) {
  html {
    scroll-behavior: smooth;
  }
}

.docs-section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s4);
  padding-block: var(--s6);
}

.docs-section > h3 {
  margin-top: var(--s4);
}

.docs-section > :where(p:not(.notice, .avatar-credit), ol, dl) {
  max-width: var(--measure);
}

.docs-section :where(p, dd) {
  color: var(--muted);
}

.docs-section > .notice {
  color: var(--text);
}

.docs-steps {
  display: grid;
  gap: var(--s5);
  padding: 0;
  list-style: none;
}

.docs-steps li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s4);
}

.docs-steps .list-icon,
.security-list .list-icon {
  color: var(--muted);
}

.docs-steps h3 {
  margin-bottom: var(--s1);
}

.docs-code-head {
  display: flex;
  gap: var(--s4);
  align-items: center;
  justify-content: space-between;
  margin-top: var(--s4);
}

.docs-code-note {
  font-size: var(--t-sm);
}

.docs-columns {
  display: grid;
  gap: var(--s5);
  align-items: start;
}

/* An identifier split in the middle reads as two, so these columns fit their longest one. */
.docs-definition-table :where(th:first-child),
.docs-endpoints :where(th:nth-child(-n + 2), td:first-child) {
  width: 1%;
  white-space: nowrap;
}

.method {
  color: var(--muted);
  font-family: var(--font-mono);
}

.docs-section > .avatar-showcase {
  margin-top: var(--s4);
}

.docs-topics {
  display: grid;
  gap: var(--s5);
}

.docs-topics dt {
  margin-bottom: var(--s1);
  font-weight: var(--weight-strong);
}

.security-list {
  display: grid;
  gap: var(--s3);
  padding: 0;
  list-style: none;
}

.security-list li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s4);
}

@media (min-width: 72rem) {
  .docs-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 48rem) {
  .docs-code {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* One endpoint per block: method, path, then purpose. */
  .docs-endpoints {
    position: relative;
    display: block;
  }

  .docs-endpoints thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .docs-endpoints tbody {
    display: block;
  }

  .docs-endpoints tbody tr {
    display: grid;
    gap: var(--s1);
    padding: var(--s3);
  }

  .docs-endpoints tbody tr + tr {
    border-top: 2px solid var(--line);
  }

  .docs-endpoints tbody :where(th, td) {
    width: auto;
    padding: 0;
    white-space: normal;
    border: 0;
  }
}
`;

export const docsStyles = `${uiBaseStyles}${uiControlStyles}${readingStyles}${docsPageStyles}`;
