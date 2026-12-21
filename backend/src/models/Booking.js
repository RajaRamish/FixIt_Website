const mongoose = require('mongoose');
const { BOOKING_STATUS } = require('../constants/bookingStatus');

const historySchema = new mongoose.Schema(
  {
    from: { type: String, enum: Object.values(BOOKING_STATUS) }, // absent for the initial entry
    to: { type: String, enum: Object.values(BOOKING_STATUS), required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    byRole: { type: String, required: true },
    at: { type: Date, required: true },
    note: { type: String, maxlength: 500 },
    isAdminOverride: { type: Boolean, default: false },
  },
  { _id: false }
);

// Copy of the service details at booking time: later edits or deletion of the service
// never change what the customer agreed to.
const serviceSnapshotSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceCategory' },
    categoryName: { type: String },
    priceType: { type: String },
    estimatedDuration: { type: Number },
    providerBusinessName: { type: String },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'ProviderProfile', required: true },
    // The provider's login account, so ownership is checked directly against req.user.
    providerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },

    serviceSnapshot: { type: serviceSnapshotSchema, required: true },
    // Price the customer saw when booking (Service.basePrice at that moment). For hourly /
    // starting_from services it is a reference price; no payment is processed yet.
    agreedPrice: { type: Number, required: true, min: [0.01, 'Agreed price must be greater than 0'] },

    bookingDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // business time zone
    preferredTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    scheduledAt: { type: Date, required: true }, // exact instant (for sorting / reminders)

    serviceAddress: {
      address: { type: String, required: true, trim: true, maxlength: 200 },
      city: { type: String, required: true, trim: true, maxlength: 60 },
    },
    contactName: { type: String, required: true, trim: true, maxlength: 60 },
    contactPhone: { type: String, required: true, trim: true, maxlength: 20 },
    customerNotes: { type: String, trim: true, maxlength: 500 },

    status: {
      type: String,
      enum: { values: Object.values(BOOKING_STATUS), message: 'Invalid booking status' },
      default: BOOKING_STATUS.PENDING,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledByRole: { type: String },
    statusHistory: { type: [historySchema], default: [] },

    // ---- Internal (never returned by the API) ----
    // Exists only while the booking is open; the unique index below makes "same customer,
    // same service, same start time" impossible twice, even for simultaneous requests.
    duplicateKey: { type: String },
    // Client-supplied "Idempotency-Key" header + a hash of the request it belonged to.
    idempotencyKey: { type: String },
    requestFingerprint: { type: String },
  },
  { timestamps: true }
);

bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ providerUser: 1, createdAt: -1 });
bookingSchema.index({ provider: 1, status: 1 });
bookingSchema.index({ service: 1, status: 1 });
bookingSchema.index({ status: 1, bookingDate: 1 });
// Dashboard analytics: bookings created in a date range, grouped by status / period.
bookingSchema.index({ createdAt: -1, status: 1 });
bookingSchema.index({ duplicateKey: 1 }, { unique: true, partialFilterExpression: { duplicateKey: { $type: 'string' } } });
bookingSchema.index(
  { customer: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

bookingSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    delete ret.duplicateKey;
    delete ret.idempotencyKey;
    delete ret.requestFingerprint;
    return ret;
  },
});

module.exports = mongoose.model('Booking', bookingSchema);
