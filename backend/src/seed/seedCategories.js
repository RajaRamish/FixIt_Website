// Inserts the default service categories. Safe to run repeatedly: existing categories
// (matched by name, case-insensitive) are left untouched.
// Usage:  npm run seed:categories
const { connectDB, disconnectDB } = require('../config/db');
const ServiceCategory = require('../models/ServiceCategory');
const { CASE_INSENSITIVE } = require('../constants/collation');

// `icon` values are Bootstrap Icons class names (the frontend uses Bootstrap 5).
const DEFAULT_CATEGORIES = [
  { name: 'Plumbing', icon: 'bi-droplet', description: 'Leak repair, pipe fitting, taps, geysers and drainage.' },
  { name: 'Electrical Work', icon: 'bi-lightning-charge', description: 'Wiring, switches, fans, lighting and electrical faults.' },
  { name: 'AC Repair', icon: 'bi-snow', description: 'AC servicing, gas refill, installation and repair.' },
  { name: 'Carpentry', icon: 'bi-hammer', description: 'Furniture repair, doors, windows and woodwork.' },
  { name: 'Car Repair', icon: 'bi-car-front', description: 'Car servicing, diagnostics and mechanical repair.' },
  { name: 'Bike Repair', icon: 'bi-bicycle', description: 'Motorbike servicing, tuning and repair.' },
  { name: 'Roadside Assistance', icon: 'bi-cone-striped', description: 'Emergency help for breakdowns on highways and roads.' },
  { name: 'Appliance Repair', icon: 'bi-tools', description: 'Washing machines, refrigerators, ovens and other appliances.' },
];

const run = async () => {
  await connectDB();

  let created = 0;
  for (const category of DEFAULT_CATEGORIES) {
    // eslint-disable-next-line no-await-in-loop
    const exists = await ServiceCategory.findOne({ name: category.name }).collation(CASE_INSENSITIVE).select('_id');
    if (exists) continue;
    // eslint-disable-next-line no-await-in-loop
    await ServiceCategory.create(category);
    created += 1;
  }

  console.log(`Categories: ${created} created, ${DEFAULT_CATEGORIES.length - created} already existed.`);
  await disconnectDB();
};

run().catch(async (error) => {
  console.error('Seeding failed:', error.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
