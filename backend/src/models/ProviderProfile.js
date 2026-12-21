const mongoose = require('mongoose');
const { CASE_INSENSITIVE } = require('../constants/collation');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');

const providerProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User is required'],
      unique: true, // one profile per provider account
    },
    businessName: {
      type: String,
      required: [true, 'Business name is required'],
      trim: true,
      minlength: [2, 'Business name must be at least 2 characters'],
      maxlength: [100, 'Business name must be at most 100 characters'],
    },
    bio: { type: String, trim: true, maxlength: [1000, 'Bio must be at most 1000 characters'] },
    phone: { type: String, required: [true, 'Phone number is required'], trim: true, maxlength: 20 },
    profileImage: { type: String, trim: true, maxlength: [500, 'Profile image URL must be at most 500 characters'] },
    serviceAreas: {
      type: [{ type: String, trim: true, minlength: 2, maxlength: 60 }],
      validate: {
        validator: (value) => Array.isArray(value) && value.length >= 1 && value.length <= 10,
        message: 'Provide between 1 and 10 service areas',
      },
    },
    // NOTE: the field name "categories" is relied upon by categoryService (delete protection).
    categories: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ServiceCategory' }],
      validate: {
        validator: (value) => Array.isArray(value) && value.length >= 1 && value.length <= 10,
        message: 'Select between 1 and 10 service categories',
      },
    },
    experienceYears: {
      type: Number,
      default: 0,
      min: [0, 'Experience years cannot be negative'],
      max: [60, 'Experience years must be at most 60'],
    },

    // ---- Admin-controlled fields (never writable by the provider) ----
    verificationStatus: {
      type: String,
      enum: { values: Object.values(VERIFICATION_STATUS), message: 'Invalid verification status' },
      default: VERIFICATION_STATUS.PENDING,
    },
    verificationNote: { type: String, trim: true, maxlength: 500 },
    verifiedAt: { type: Date },
    isActive: { type: Boolean, default: true }, // account status, mirrored on User.isActive

    // ---- Provider-controlled ----
    isAvailable: { type: Boolean, default: true },

    // ---- Maintained by the reviews module (Module 6); read-only here ----
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    totalReviews: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

providerProfileSchema.index({ verificationStatus: 1, isAvailable: 1, isActive: 1 });
providerProfileSchema.index({ businessName: 1 }, { collation: CASE_INSENSITIVE });
providerProfileSchema.index({ categories: 1 });
providerProfileSchema.index({ createdAt: -1 });

providerProfileSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('ProviderProfile', providerProfileSchema);
