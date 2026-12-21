// Date ranges for analytics. Inputs are calendar dates ("YYYY-MM-DD") in the business time
// zone (UTC+05:00, see bookingTime.js); both ends are INCLUSIVE for the caller. Internally
// the range is [from, to) so the whole last day is included.
const ApiError = require('./ApiError');
const { BUSINESS_UTC_OFFSET_MINUTES, toScheduledAt } = require('./bookingTime');

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEZONE = '+05:00'; // MongoDB "timezone" option matching BUSINESS_UTC_OFFSET_MINUTES

const todayInBusinessZone = (now = new Date()) =>
  new Date(now.getTime() + BUSINESS_UTC_OFFSET_MINUTES * 60 * 1000).toISOString().slice(0, 10);

const startOf = (dateString) => toScheduledAt(dateString, '00:00');
const addDays = (dateString, days) => {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
};

const fail = (field, message) => new ApiError(400, 'Validation failed', [{ field, message }]);

// defaultDays: when no dates are sent, use the last N days (null = no range at all).
// maxDays:     longest span allowed (null = unlimited).
const resolveRange = ({ dateFrom, dateTo } = {}, { defaultDays = null, maxDays = null, now = new Date() } = {}) => {
  if (!dateFrom && !dateTo && !defaultDays) {
    return { from: null, to: null, dateFrom: null, dateTo: null };
  }

  let start = dateFrom;
  let end = dateTo;
  if (defaultDays) {
    if (!end) end = todayInBusinessZone(now); // only dateFrom sent: up to today
    if (!start) start = addDays(end, -(defaultDays - 1)); // no dateFrom: the last N days up to dateTo
  }

  if (start && end) {
    if (start > end) throw fail('dateFrom', 'dateFrom must not be after dateTo');
    const span = (startOf(end).getTime() - startOf(start).getTime()) / DAY_MS + 1;
    if (maxDays && span > maxDays) throw fail('dateTo', `The date range must not be longer than ${maxDays} days`);
  }

  return {
    from: start ? startOf(start) : null,
    to: end ? new Date(startOf(end).getTime() + DAY_MS) : null,
    dateFrom: start || null,
    dateTo: end || null,
  };
};

// MongoDB match fragment for a date field ({} when the range is open).
const rangeMatch = (field, range) => {
  const cond = {};
  if (range.from) cond.$gte = range.from;
  if (range.to) cond.$lt = range.to;
  return Object.keys(cond).length > 0 ? { [field]: cond } : {};
};

module.exports = { TIMEZONE, resolveRange, rangeMatch, todayInBusinessZone };
