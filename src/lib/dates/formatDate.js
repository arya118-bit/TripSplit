export function formatCalendarDate(
  dateStr,
  options = { month: 'short', day: 'numeric', year: 'numeric' }
) {
  if (!dateStr) return null;
  const normalized = String(dateStr).trim().slice(0, 10);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
    ? new Date(`${normalized}T00:00:00Z`)
    : new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);

  return new Intl.DateTimeFormat('en-IN', {
    ...options,
    timeZone: 'UTC',
  })
    .format(parsed)
    .replace(/[\u00a0\u202f]/g, ' ');
}

export function formatCalendarDateRange(start, end) {
  if (!start && !end) return 'Dates flexible';
  const startText = formatCalendarDate(start);
  const endText = formatCalendarDate(end);
  if (startText && endText) return `${startText} – ${endText}`;
  return startText ? `From ${startText}` : `Until ${endText}`;
}

export function formatIsoDateTime(
  isoString,
  { timeZone, includeYear = false } = {}
) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const opts = {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...(includeYear ? { year: 'numeric' } : {}),
    ...(timeZone ? { timeZone } : {}),
  };

  return new Intl.DateTimeFormat('en-IN', opts)
    .format(date)
    .replace(/[\u00a0\u202f]/g, ' ');
}
