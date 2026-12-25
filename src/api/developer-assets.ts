import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';

const consoleStyles = `
.console-identity {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2) var(--s4);
  align-items: center;
  min-width: 0;
}

.console-player {
  display: inline-flex;
  gap: var(--s2);
  align-items: center;
  min-width: 0;
}

.console-face {
  flex: none;
  width: 2rem;
  height: 2rem;
  image-rendering: pixelated;
}

/* The wordmark, the player and Sign out share one row down to about 23rem. A long name is cut
   there, and below that width the player gets a row of its own. */
@media (max-width: 40rem) {
  .brand-wordmark-image {
    width: 8rem;
  }

  .page-nav {
    flex: 1 1 13rem;
  }

  .console-identity {
    flex: 1;
    flex-wrap: nowrap;
    gap: var(--s2);
    justify-content: flex-end;
    font-size: var(--t-sm);
  }

  .console-identity form {
    flex: none;
  }

  .console-identity .button-icon {
    display: none;
  }

  .console-player-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.console-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s6);
  align-content: start;
  max-width: 60rem;
}

/* Names the application on small screens, where the sidebar is a row of links. */
.console-subject {
  display: none;
  gap: var(--s3);
  align-items: center;
  font-weight: 700;
}

@media (max-width: 58rem) {
  .console-subject {
    display: flex;
  }
}

.console-section {
  display: grid;
  gap: var(--s4);
}

/* A value with a button is higher than its label, and the button can wrap under the value. */
.summary-list > div:has(.button) {
  align-items: baseline;
}

.console-section > p {
  max-width: var(--measure);
  color: var(--muted);
}

.console-danger {
  padding-top: var(--s6);
  border-top: 1px solid var(--line);
}

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));
  gap: var(--s4);
  padding: 0;
  list-style: none;
}

.app-card {
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--s3);
  height: 100%;
  padding: var(--s4);
  text-decoration: none;
}

.app-card:hover {
  color: var(--text);
  border-color: var(--line-strong);
}

.app-card-name {
  font-weight: 700;
  line-height: 1.4;
}

@media (max-width: 40rem) {
  .app-card {
    grid-template-rows: auto auto;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--s1) var(--s4);
    align-content: center;
  }

  .app-card .app-tile {
    grid-row: 1 / 3;
  }

  .app-card-name {
    align-self: end;
  }
}

.app-status {
  display: inline-flex;
  gap: var(--s2);
  align-items: center;
  color: var(--muted);
  font-size: var(--t-sm);
}

/* Statuses differ in length, so on phones all of them take the line under the text. */
@media (max-width: 40rem) {
  .row-list :where(.app-tile, .console-face) ~ .app-status {
    flex: 1 0 100%;
    padding-left: calc(2rem + var(--s4));
  }
}

.console-empty {
  display: grid;
  gap: var(--s4);
  justify-items: start;
  max-width: var(--measure);
  color: var(--muted);
}

.console-form {
  display: grid;
  gap: var(--s5);
  max-width: var(--reading-width);
}

.console-form legend {
  margin-bottom: var(--s2);
}

::file-selector-button {
  padding: 0;
  margin-right: var(--s3);
  color: var(--text);
  font: inherit;
  text-decoration: underline;
  background: transparent;
  border: 0;
  cursor: pointer;
}

/* Cancel stands left and the action right. On phones the action comes first, as in the markup. */
.console-actions {
  display: flex;
  flex-direction: row-reverse;
  gap: var(--s3);
  justify-content: space-between;
}

@media (max-width: 40rem) {
  .console-actions {
    flex-direction: column;
  }
}

.console-icon {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s5);
  align-items: start;
}

.console-warning {
  padding-left: var(--s3);
  border-left: 2px solid var(--line-strong);
}

.console-copy,
.console-owner {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2) var(--s4);
  align-items: center;
}

.console-copy code {
  overflow-wrap: anywhere;
}

.console-owner {
  flex-wrap: nowrap;
  gap: var(--s3);
}

.console-owner div > code {
  display: block;
  color: var(--muted);
  font-size: var(--t-sm);
}

/* Lines after the first are indented, so a wrapped address does not look like the next one. */
.console-uris {
  display: grid;
  gap: var(--s2);
  padding: 0;
  list-style: none;
}

.console-uris li {
  padding-left: 1.5em;
  text-indent: -1.5em;
}

.console-secret {
  display: grid;
  gap: var(--s2);
}

.console-confirm {
  display: grid;
  gap: var(--s4);
  max-width: var(--reading-width);
}

.console-confirm > p {
  color: var(--muted);
}

.console-confirm .console-actions {
  margin-top: var(--s2);
}

.console-search {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.console-search input {
  flex: 1 1 14rem;
}

.console-filter {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2) var(--s4);
  color: var(--muted);
  font-size: var(--t-sm);
}

.console-pages {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3);
  align-items: center;
  color: var(--muted);
}

.console-queue {
  display: grid;
  gap: var(--s4);
  padding: 0;
  list-style: none;
}

.console-request {
  display: grid;
  gap: var(--s4);
}

.console-request-head,
.console-profile {
  display: flex;
  gap: var(--s3);
  align-items: center;
}

.console-role {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.console-role select {
  flex: 0 1 14rem;
}
`;

export const developerStyles = `${uiBaseStyles}${uiControlStyles}${consoleStyles}`;
