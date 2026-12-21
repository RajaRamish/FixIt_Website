// Verified platform rules, built from the SAME constants the booking and review modules
// enforce. The model may answer policy questions only from this object, and anything that is
// not in here is listed under `cannotVerify` so the assistant says so instead of guessing.
const {
  BOOKING_STATUS,
  ACTOR_TRANSITIONS,
  PROVIDER_CONTACT_VISIBLE_STATUSES,
} = require('../../constants/bookingStatus');
const { REVIEW_EDIT_WINDOW_DAYS } = require('../../constants/reviewStatus');
const { MIN_LEAD_MINUTES, MAX_DAYS_AHEAD } = require('../../utils/bookingTime');

const BOOKING_ENDPOINT = Object.freeze({ method: 'POST', path: '/api/v1/bookings' });

const BOOKING_REQUIRED_FIELDS = Object.freeze([
  { field: 'serviceId', description: 'ID of the chosen service' },
  { field: 'bookingDate', description: 'Date as YYYY-MM-DD (Pakistan time, UTC+05:00)' },
  { field: 'preferredTime', description: 'Time as HH:mm, 24-hour clock' },
  { field: 'address', description: 'Service address, 5-200 characters' },
  { field: 'city', description: 'City, 2-60 characters' },
]);

const BOOKING_OPTIONAL_FIELDS = Object.freeze([
  { field: 'contactName', description: 'Name of the contact person (defaults to the account name)' },
  { field: 'contactPhone', description: 'Contact phone (defaults to the account phone)' },
  { field: 'notes', description: 'Extra details for the provider, up to 500 characters' },
]);

const getPlatformFacts = () => ({
  timeZone: 'Pakistan time (UTC+05:00)',
  booking: {
    whoCanBook: 'Only logged-in customers, and only by confirming in the FixIt app themselves.',
    assistantCanBook: false,
    requiredFields: BOOKING_REQUIRED_FIELDS,
    optionalFields: BOOKING_OPTIONAL_FIELDS,
    earliestStartMinutesFromNow: MIN_LEAD_MINUTES,
    latestStartDaysAhead: MAX_DAYS_AHEAD,
    flow: [
      'Choose a service.',
      'Enter date, time, address and city, then confirm the booking request in the app.',
      `The request starts as "${BOOKING_STATUS.PENDING}". The provider then accepts or rejects it; acceptance is the confirmation.`,
      'After acceptance the provider moves it to in progress and then completed.',
    ],
    duplicateRule: 'A customer cannot hold two open bookings for the same service and start time.',
    providerPhoneVisibleWhenStatusIs: [...PROVIDER_CONTACT_VISIBLE_STATUSES],
    onlinePayments: 'The platform does not process payments; listed prices are reference prices.',
  },
  statuses: {
    [BOOKING_STATUS.PENDING]: 'Sent, waiting for the provider to accept or reject.',
    [BOOKING_STATUS.ACCEPTED]: 'The provider accepted; this is the confirmation.',
    [BOOKING_STATUS.IN_PROGRESS]: 'The provider has started the work.',
    [BOOKING_STATUS.COMPLETED]: 'The work is finished.',
    [BOOKING_STATUS.REJECTED]: 'The provider declined the request.',
    [BOOKING_STATUS.CANCELLED]: 'The booking was cancelled.',
  },
  cancellation: {
    customerCanCancelWhenStatusIs: Object.keys(ACTOR_TRANSITIONS.customer),
    otherwise: 'Customers cannot cancel once the work is in progress, completed, rejected or already cancelled.',
    reason: 'An optional reason of 3-500 characters can be given.',
  },
  reviews: {
    ratingScale: 'Whole number from 1 to 5',
    whoCanReview: 'The customer of a completed booking, once per booking.',
    editableForDays: REVIEW_EDIT_WINDOW_DAYS,
    moderation: 'Admins can hide reviews that break the rules; hidden reviews are not shown or counted.',
  },
  providers: {
    visibility: 'Only admin-verified, active providers with active services in active categories are shown.',
    availability: 'A provider who has marked themselves unavailable cannot receive new bookings.',
  },
  cannotVerify: [
    'cancellation fees or refunds',
    'payment methods',
    'exact arrival times or provider response times',
    'any information not present in this context',
  ],
});

// Deterministic next-step hint returned to the frontend with recommendations. The customer
// performs this call themselves; the assistant never does.
const getBookingNextStep = () => ({
  performedByAssistant: false,
  requiresCustomerConfirmation: true,
  endpoint: BOOKING_ENDPOINT,
  requiredFields: BOOKING_REQUIRED_FIELDS.map((item) => item.field),
  optionalFields: BOOKING_OPTIONAL_FIELDS.map((item) => item.field),
  optionalHeaders: ['Idempotency-Key'],
});

module.exports = { getPlatformFacts, getBookingNextStep, BOOKING_ENDPOINT };
