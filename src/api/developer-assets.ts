import { pixelFrame } from './ui/pixel.js';
import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { sideRailStyles } from './ui/side-nav.js';

const consoleStyles = `
.page-nav {
  flex: 1;
  gap: var(--s2) var(--s4);
  justify-content: space-between;
}

.console-name {
  padding-left: var(--s4);
  color: var(--muted);
  font-weight: var(--weight-medium);
  line-height: 1.5rem;
  text-decoration: none;
  border-left: 2px solid var(--line-strong);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

.console-name:hover {
  color: var(--text);
}

.console-identity {
  display: flex;
  gap: var(--s4);
  align-items: center;
  min-width: 0;
  font-size: var(--t-sm);
}

.console-identity .button {
  min-height: var(--control-height);
}

.console-player {
  display: inline-flex;
  gap: var(--s2);
  align-items: center;
  min-width: 0;
  font-weight: var(--weight-medium);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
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
    justify-content: flex-end;
  }

  .console-name,
  .console-identity .button-icon {
    display: none;
  }

  .console-identity {
    flex: 1;
    gap: var(--s2);
    justify-content: flex-end;
  }

  .console-identity form {
    flex: none;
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
  gap: var(--s5);
  align-content: start;
}

.console-content .title-row {
  margin-bottom: var(--s2);
}

.console-content .title-row-text {
  gap: var(--s1);
}

/* Names the application on small screens, where the sidebar is a row of links. */
.console-subject {
  display: none;
  gap: var(--s3);
  align-items: center;
  font-weight: var(--weight-strong);
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

@media (max-width: 58rem) {
  .console-subject {
    display: flex;
  }
}

.console-notice {
  display: flex;
  gap: var(--s3);
  font-size: var(--t-sm);
}

.console-notice .list-icon {
  color: var(--muted);
}

.console-notice[role="status"] .list-icon {
  color: var(--accent);
}

.console-notice.notice-error {
  background-color: color-mix(in srgb, var(--danger) 10%, var(--bg));
}

.console-notice.notice-error .list-icon {
  color: inherit;
}

.console-content .field-error {
  font-size: var(--t-sm);
  font-weight: var(--weight-medium);
}

.console-content [aria-invalid="true"] {
  background-color: color-mix(in srgb, var(--danger) 8%, var(--bg));
}

/* One subject per panel. The card leaves the padding to its parts, so the lines between them
   reach from edge to edge. */
.console-panel,
.console-confirm,
.console-request {
  padding: 0;
}

.console-confirm {
  max-width: var(--reading-width);
}

.console-panel-head {
  display: grid;
  gap: var(--s1);
  min-width: 0;
  padding: var(--panel-padding);
}

.console-panel-head h1 {
  font-size: var(--t-xl);
}

.console-panel-head h2,
.console-request-head h2 {
  font-size: var(--t-lg);
}

.console-panel-head p {
  max-width: var(--measure);
  color: var(--muted);
  font-size: var(--t-sm);
}

.console-confirm .console-panel-head {
  gap: var(--s3);
}

.console-panel-body {
  display: grid;
  gap: var(--s5);
  padding: var(--panel-padding);
}

.console-panel-head + form > .console-panel-body {
  padding-top: 0;
}

.console-panel-body legend {
  margin-bottom: var(--s2);
}

@media (min-width: 48rem) {
  .console-choices {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* The main action comes first in the markup. Wide screens draw it at the right end and phones
   on top. */
.console-panel-foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3) var(--s5);
  align-items: center;
  padding: var(--s3) var(--panel-padding);
  border-top: 2px solid var(--line);
}

.console-panel-actions {
  display: flex;
  flex: none;
  flex-direction: row-reverse;
  gap: var(--s3);
  margin-left: auto;
}

.console-note {
  display: flex;
  flex: 1 1 18rem;
  gap: var(--s2);
  color: var(--muted);
  font-size: var(--t-sm);
}

@media (max-width: 40rem) {
  .console-panel-foot {
    padding-block: var(--panel-padding);
  }

  .console-panel-actions {
    flex: 1 1 100%;
    flex-direction: column;
  }
}

/* A panel whose whole content is one control. */
.console-setting {
  display: grid;
  gap: var(--s4) var(--s6);
  align-items: center;
  padding: var(--panel-padding);
}

.console-setting .console-panel-head {
  padding: 0;
}

@media (min-width: 48rem) {
  .console-setting {
    grid-template-columns: minmax(0, 1fr) auto;
  }
}

.console-danger {
  margin-top: var(--s5);
  --edge: color-mix(in srgb, var(--danger) 45%, var(--line));
}

.console-control {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2) var(--s4);
  align-items: center;
  font-size: var(--t-sm);
}

.console-control > span {
  color: var(--muted);
}

.console-control select {
  flex: 0 1 12rem;
  width: auto;
}

/* Facts are ruled rows with the labels in one column. */
.console-content .summary-list {
  gap: 0;
  font-size: var(--t-sm);
}

.console-content .summary-list > div {
  align-items: center;
  padding: var(--s3) var(--panel-padding);
  border-top: 2px solid var(--line);
}

.console-panel > .summary-list:first-child > div:first-child {
  border-top: 0;
}

.console-content .summary-list dt {
  align-self: start;
  font-size: var(--t-sm);
  font-weight: var(--weight-medium);
}

/* A value with a button is higher than its label, and the button can wrap under the value. */
.summary-list > div:has(.button) {
  align-items: baseline;
}

/* The value and its button are one field. Without the script the button is missing. */
.console-copy {
  display: flex;
  width: fit-content;
  max-width: 100%;
  background-color: var(--bg);
  --edge: var(--line);
  ${pixelFrame}
}

.console-copy code {
  flex: 1;
  align-self: center;
  min-width: 0;
  padding: var(--s2) var(--s3);
  overflow-wrap: anywhere;
}

.console-copy .copy-button {
  clip-path: none;
  --button-border: transparent;
  --button-hover-border: transparent;
  --button-hover-bg: var(--surface-raised);
  --button-active-bg: var(--surface-raised);
  border-left-color: var(--line);
}

.console-copy .copy-button:focus-visible {
  outline-offset: -2px;
}

.console-owner {
  display: flex;
  gap: var(--s3);
  align-items: center;
}

.console-owner div > code {
  display: block;
  color: var(--muted);
  font-size: var(--t-xs);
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

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
  gap: var(--s4);
  padding: 0;
  list-style: none;
}

.app-card {
  display: grid;
  grid-template-rows: auto auto 1fr;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0 var(--s4);
  height: 100%;
  padding: 0;
  text-decoration: none;
}

.app-card:hover {
  --edge: var(--line-strong);
  color: var(--text);
  background-color: var(--surface-raised);
}

.app-card .app-tile {
  grid-row: 1 / 3;
  margin: var(--panel-padding) 0 0 var(--panel-padding);
}

/* A name of 100 characters would make its whole row of cards high. */
.app-card-name {
  display: -webkit-box;
  align-self: end;
  max-height: 2.8em;
  margin: var(--panel-padding) var(--panel-padding) 0 0;
  overflow: hidden;
  font-weight: var(--weight-medium);
  line-height: 1.4;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-family: var(--font-pixel);
  font-size: var(--t-lg);
}

.app-card-type {
  color: var(--muted);
  font-size: var(--t-sm);
}

.app-card .app-status {
  grid-column: 1 / -1;
  align-self: end;
  min-height: var(--control-height);
  margin-top: var(--panel-padding);
  padding-inline: var(--panel-padding);
  border-top: 2px solid var(--line);
}

.app-status {
  display: inline-flex;
  gap: var(--s2);
  align-items: center;
  color: var(--muted);
  font-size: var(--t-sm);
}

.app-status-danger {
  color: var(--danger-strong);
}

.console-empty {
  display: grid;
  gap: var(--s4);
  justify-items: center;
  padding: var(--s8) var(--panel-padding);
  color: var(--muted);
  text-align: center;
  border: 2px dashed var(--line-strong);
}

.console-empty p {
  max-width: 28rem;
}

.console-empty-icon {
  width: 3rem;
  height: 3rem;
  padding: var(--s3);
  background: var(--surface-raised);
  clip-path: var(--pixel-clip);
}

.console-panel .console-empty {
  border-width: 1px 0 0;
  border-style: solid;
  border-color: var(--line);
}

::file-selector-button {
  padding: 0 var(--s3);
  margin-right: var(--s3);
  color: var(--text);
  font: inherit;
  font-size: var(--t-sm);
  line-height: 1.625rem;
  background: var(--surface-raised);
  border: 0;
  cursor: pointer;
}

.console-icon {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
}

.console-toolbar {
  padding: var(--panel-padding);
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
  justify-content: space-between;
  padding: var(--s3) var(--panel-padding);
  color: var(--muted);
  font-size: var(--t-sm);
  border-top: 2px solid var(--line);
}

.console-rows {
  padding: 0;
}

.console-rows > li,
.console-columns > li {
  padding: var(--s4) var(--panel-padding);
}

.console-columns {
  border-top: 2px solid var(--line);
}

/* Every row has the same columns. Phones stack the text beside the picture. */
.console-columns > li {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr);
  gap: var(--s1) var(--s4);
}

.console-columns > li > :nth-child(n + 3) {
  grid-column: 2;
}

.console-columns .row-list-text {
  gap: 0;
}

.console-columns .row-list-title a {
  text-decoration: none;
}

.console-columns .row-list-title a:hover {
  text-decoration: underline;
}

.console-columns code {
  font-size: var(--t-xs);
}

@media (min-width: 48rem) {
  .console-columns > li {
    grid-template-columns: 2rem minmax(0, 1fr) 8rem 8rem;
  }

  .console-columns-wide > li {
    grid-template-columns: 2rem minmax(0, 1fr) 18rem 8.5rem;
  }

  .console-columns > li > :nth-child(n + 3) {
    grid-column: auto;
  }
}

.console-pages {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: var(--s3);
  align-items: center;
  padding: var(--s3) var(--panel-padding);
  color: var(--muted);
  font-size: var(--t-sm);
  border-top: 2px solid var(--line);
}

.console-pages > span {
  grid-column: 2;
}

.console-pages > a {
  justify-self: end;
}

.console-pages > a[rel="prev"] {
  justify-self: start;
}

.console-queue {
  display: grid;
  gap: var(--s5);
  padding: 0;
  list-style: none;
}

.console-request-head {
  display: flex;
  gap: var(--s3);
  align-items: center;
  padding: var(--s4) var(--panel-padding);
}

.console-request-head .row-list-text {
  gap: 0;
}

.console-profile {
  display: flex;
  gap: var(--s4);
  align-items: center;
}

.console-profile .console-face {
  width: 4rem;
  height: 4rem;
}
`;

export const developerStyles = `${uiBaseStyles}${uiControlStyles}${sideRailStyles}${consoleStyles}`;
