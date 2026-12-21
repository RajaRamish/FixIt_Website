const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

const connectDB = async () => {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });

  // Make sure unique indexes (e.g. User.email) exist before serving traffic.
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  console.log(`MongoDB connected (database: ${mongoose.connection.name})`);
};

const disconnectDB = async () => {
  await mongoose.disconnect();
};

module.exports = { connectDB, disconnectDB };
