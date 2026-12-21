// Creates the first admin account from ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD in .env.
// Usage:  npm run seed:admin
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const { ROLES } = require('../constants/roles');

const run = async () => {
  const { name, email, password } = env.adminSeed;

  const problems = [];
  if (!name || name.length < 2) problems.push('ADMIN_NAME (min 2 characters)');
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) problems.push('ADMIN_EMAIL (valid email)');
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    problems.push('ADMIN_PASSWORD (min 8 characters with a letter and a number)');
  }
  if (problems.length > 0) {
    console.error('Set these in backend/.env before seeding:\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }

  await connectDB();

  const normalizedEmail = email.toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });

  if (existing) {
    console.log(`A user with email ${normalizedEmail} already exists (role: ${existing.role}). Nothing changed.`);
  } else {
    await User.create({ name, email: normalizedEmail, password, role: ROLES.ADMIN });
    console.log(`Admin account created for ${normalizedEmail}.`);
    console.log('You can now remove ADMIN_PASSWORD from your .env file.');
  }

  await disconnectDB();
};

run().catch(async (error) => {
  console.error('Seeding failed:', error.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
