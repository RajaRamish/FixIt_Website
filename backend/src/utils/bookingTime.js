// Booking dates are calendar dates ("YYYY-MM-DD") plus a 24h time ("HH:mm") in the
// business time zone (Pakistan, UTC+05:00, no daylight saving).
const BUSINESS_UTC_OFFSET_MINUTES = 5 * 60;
const MIN_LEAD_MINUTES = 30; // a booking must start at least this far in the future
const MAX_DAYS_AHEAD = 180;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// True only for real calendar dates ("2026-02-31" is rejected).
const isRealDate = (value) => {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const isValidTime = (value) => typeof value === 'string' && TIME_REGEX.test(value);

// Exact instant of a business-time-zone date + time.
const toScheduledAt = (date, time) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hours, minutes) - BUSINESS_UTC_OFFSET_MINUTES * 60 * 1000);
};

// Returns an error message, or null when the date/time is acceptable.
const validateSchedule = (date, time, now = new Date()) => {
  const scheduledAt = toScheduledAt(date, time);
  if (scheduledAt.getTime() < now.getTime() + MIN_LEAD_MINUTES * 60 * 1000) {
    return `The booking must start at least ${MIN_LEAD_MINUTES} minutes from now`;
  }
  if (scheduledAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    return `Bookings can be made at most ${MAX_DAYS_AHEAD} days in advance`;
  }
  return null;
};

module.exports = {
  BUSINESS_UTC_OFFSET_MINUTES,
  MIN_LEAD_MINUTES,
  MAX_DAYS_AHEAD,
  isRealDate,
  isValidTime,
  toScheduledAt,
  validateSchedule,
};
