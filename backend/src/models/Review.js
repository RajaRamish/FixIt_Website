const mongoose = require('mongoose');
const { REVIEW_STATUS } = require('../constants/reviewStatus');

const reviewSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'ProviderProfile', required: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    // One review per booking (enforced by the unique index below, not only by a pre-check).
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    // Kept so the review still reads correctly if the service is later renamed or deleted.
    serviceTitle: { type: String, required: true, trim: true },

    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
      validate: { validator: Number.isInteger, message: 'Rating must be a whole number' },
    },
    comment: { type: String, trim: true, maxlength: [1000, 'Review text must be at most 1000 characters'] },
    editedAt: { type: Date }, // set when the customer edits their own review (edits are never silent)

    // ---- Moderation (admins only). Admins can hide / restore but never change the content. ----
    status: {
      type: String,
      enum: { values: Object.values(REVIEW_STATUS), message: 'Invalid review status' },
      default: REVIEW_STATUS.PUBLISHED,
    },
    moderationNote: { type: String, trim: true, maxlength: 500 },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
  },
  { timestamps: true }
);

reviewSchema.index({ provider: 1, status: 1, createdAt: -1 });
reviewSchema.index({ service: 1, status: 1, createdAt: -1 });
reviewSchema.index({ customer: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });
reviewSchema.index({ createdAt: -1 }); // dashboard: recent reviews / date ranges

reviewSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Review', reviewSchema);
