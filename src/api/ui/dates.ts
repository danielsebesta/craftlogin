import { escapeHtml } from '../html.js';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

/** A moment as stored: a date, an ISO string or milliseconds. */
type Moment = Date | number | string;

export function renderDate(moment: Moment): string {
  const date = new Date(moment);
  return `<time datetime="${date.toISOString()}">${escapeHtml(dateFormat.format(date))}</time>`;
}

export function renderDateTime(moment: Moment): string {
  const date = new Date(moment);
  return `<time datetime="${date.toISOString()}">${escapeHtml(`${dateFormat.format(date)}, ${timeFormat.format(date)} UTC`)}</time>`;
}
