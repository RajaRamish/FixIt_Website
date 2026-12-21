const mongoose = require('mongoose');
const slugify = require('../utils/slugify');
const { CASE_INSENSITIVE } = require('../constants/collation');

const serviceCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      minlength: [2, 'Category name must be at least 2 characters'],
      maxlength: [50, 'Category name must be at most 50 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Category name must contain at least one letter or number (a-z, 0-9)'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: { type: String, trim: true, maxlength: [500, 'Description must be at most 500 characters'] },
    icon: { type: String, trim: true, maxlength: [50, 'Icon must be at most 50 characters'] },
    image: { type: String, trim: true, maxlength: [500, 'Image URL must be at most 500 characters'] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Unique, case-insensitive name, so "Plumbing" and "plumbing" are the same category (slug uniqueness comes from `unique: true` above).
serviceCategorySchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
// Public listing: active categories sorted by name.
serviceCategorySchema.index({ isActive: 1, name: 1 }, { collation: CASE_INSENSITIVE });

// The slug is always derived from the name, so it can never be set by a client.
serviceCategorySchema.pre('validate', function generateSlug() {
  if (this.name && (this.isModified('name') || !this.slug)) {
    this.slug = slugify(this.name);
  }
});

serviceCategorySchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('ServiceCategory', serviceCategorySchema);
