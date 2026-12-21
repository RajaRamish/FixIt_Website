const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { signToken } = require('../utils/token');
const { ROLES, PUBLIC_REGISTRATION_ROLES } = require('../constants/roles');

// A valid bcrypt hash of a throw-away string. Used so login takes the same time
// whether or not the email exists (prevents account enumeration via timing).
const DUMMY_HASH = '$2b$12$oniunsMYKrfqPxwARGHL2ejxAjhegXxNdr1Rg.StnVe9.xvQ48Y6q';

const PROFILE_FIELDS = ['name', 'phone', 'city', 'address', 'profileImage'];
const PROFILE_FIELDS = ['name', 'phone', 'city', 'address'];

const pick = (source, keys) =>
  keys.reduce((acc, key) => {
    if (source[key] !== undefined) acc[key] = source[key];
    return acc;
  }, {});

const register = async (data) => {
  const role = data.role || ROLES.CUSTOMER;

  // Public registration must never create privileged accounts.
  if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
    throw new ApiError(403, 'Admin accounts cannot be created through public registration');
  }

  const existing = await User.findOne({ email: data.email }).select('_id');
  if (existing) throw new ApiError(409, 'An account with this email already exists');

  const user = await User.create({
    name: data.name,
    email: data.email,
    password: data.password,
    role,
    ...pick(data, ['phone', 'city', 'address']),
  });

  return { user, token: signToken(user._id) };
};

const login = async ({ email, password }) => {
  const user = await User.findOne({ email }).select('+password');

  const passwordMatches = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(password, DUMMY_HASH).then(() => false);

  if (!user || !passwordMatches) throw new ApiError(401, 'Invalid email or password');
  if (!user.isActive) throw new ApiError(403, 'This account has been deactivated');

  // Targeted update: avoids re-saving (and re-hashing) the password field.
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return { user, token: signToken(user._id) };
};

const updateProfile = async (userId, data) => {
  // Whitelist: role, email, isActive, password etc. can never be changed here.
  const updates = pick(data, PROFILE_FIELDS);
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');

  user.set(updates);
  await user.save();
  return user;
};

const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId).select('+password');
  if (!user) throw new ApiError(404, 'User not found');

  if (!(await user.comparePassword(currentPassword))) {
    throw new ApiError(401, 'Current password is incorrect');
  }
  if (currentPassword === newPassword) {
    throw new ApiError(400, 'New password must be different from the current password');
  }

  user.password = newPassword; // hashed by the pre-save hook
  user.passwordChangedAt = new Date(); // invalidates every token issued before this moment
  await user.save();

  return { user, token: signToken(user._id) };
};

module.exports = { register, login, updateProfile, changePassword };
