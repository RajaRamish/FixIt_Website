const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { ROLES } = require('../constants/roles');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [60, 'Name must be at most 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email is too long'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // never returned by default queries
    },
    role: {
      type: String,
      enum: { values: Object.values(ROLES), message: 'Invalid role' },
      default: ROLES.CUSTOMER,
    },
    phone: { type: String, trim: true, maxlength: 20 },
    city: { type: String, trim: true, maxlength: 60 },
    address: { type: String, trim: true, maxlength: 200 },
    profileImage: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true },
    passwordChangedAt: { type: Date },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

// Dashboard: newest users, and user counts per role.
userSchema.index({ createdAt: -1 });
userSchema.index({ role: 1 });

// Hash only when the password is new or changed.

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, env.bcryptRounds);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  // Requires the document to have been loaded with .select('+password')
  return bcrypt.compare(candidate, this.password);
};

// True if the password was changed after the given JWT "iat" (seconds).
userSchema.methods.changedPasswordAfter = function changedPasswordAfter(jwtIssuedAt) {
  if (!this.passwordChangedAt) return false;
  return Math.floor(this.passwordChangedAt.getTime() / 1000) > jwtIssuedAt;
};

// Never serialise sensitive / internal fields.
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.__v;
    delete ret.passwordChangedAt;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
