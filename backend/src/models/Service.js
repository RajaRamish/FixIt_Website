const mongoose = require('mongoose');
const slugify = require('../utils/slugify');
const { PRICE_TYPES, MAX_ADDITIONAL_IMAGES, MAX_PRICE } = require('../constants/serviceOptions');

const serviceSchema = new mongoose.Schema(
  {
    // Owner. `provider` is the ProviderProfile; `user` is its login account (kept so ownership
    // can be checked directly against the authenticated user).
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProviderProfile',
      required: [true, 'Provider is required'],
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User is required'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceCategory',
      required: [true, 'Category is required'],
    },
    title: {
      type: String,
      required: [true, 'Service title is required'],
      trim: true,
      minlength: [3, 'Service title must be at least 3 characters'],
      maxlength: [100, 'Service title must be at most 100 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Service title must contain at least one letter or number (a-z, 0-9)'],
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [2000, 'Description must be at most 2000 characters'],
    },
    basePrice: {
      type: Number,
      required: [true, 'Base price is required'],
      min: [0.01, 'Base price must be greater than 0'],
      max: [MAX_PRICE, `Base price must be at most ${MAX_PRICE}`],
    },
    priceType: {
      type: String,
      enum: { values: Object.values(PRICE_TYPES), message: 'Invalid price type' },
      default: PRICE_TYPES.FIXED,
    },
    // Minutes.
    estimatedDuration: {
      type: Number,
      min: [5, 'Estimated duration must be at least 5 minutes'],
      max: [10080, 'Estimated duration must be at most 10080 minutes (7 days)'],
    },
    image: { type: String, trim: true, maxlength: [500, 'Image URL must be at most 500 characters'] },
    images: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      validate: {
        validator: (value) => value.length <= MAX_ADDITIONAL_IMAGES,
        message: `You can add at most ${MAX_ADDITIONAL_IMAGES} additional images`,
      },
    },
    isActive: { type: Boolean, default: true },

    // ---- Maintained by the reviews module (Module 6); never writable through the API ----
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    totalReviews: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

// A provider cannot have two services whose titles produce the same slug.
serviceSchema.index({ provider: 1, slug: 1 }, { unique: true });
serviceSchema.index({ user: 1, createdAt: -1 });
// Public listing: active services by category / price / newest.
serviceSchema.index({ isActive: 1, category: 1, basePrice: 1 });
serviceSchema.index({ isActive: 1, createdAt: -1 });
// Dashboard: recent services and the most-reviewed / highest-rated rankings.
serviceSchema.index({ createdAt: -1 });
serviceSchema.index({ totalReviews: -1, averageRating: -1 });
serviceSchema.index({ averageRating: -1, totalReviews: -1 });

// The slug is always derived from the title, so a client can never set it.
serviceSchema.pre('validate', function generateSlug() {
  if (this.title && (this.isModified('title') || !this.slug)) {
    this.slug = slugify(this.title);
  }
});

serviceSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Service', serviceSchema);
