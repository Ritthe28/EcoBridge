import mongoose from 'mongoose';

// Let offline development serve the UI and expose database readiness.
mongoose.set('bufferCommands', false);

export async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) return false;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return true;
}

let databaseInitialization;

export function initializeDatabase() {
  if (!process.env.MONGODB_URI) return Promise.resolve(false);
  // Share one connection attempt across requests to the same server or Vercel function.
  if (!databaseInitialization) {
    databaseInitialization = connectDB().then(async connected => {
      // Ensure unique indexes are ready before accepting registrations or transactional writes.
      await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()));
      return connected;
    }).catch(error => {
      databaseInitialization = undefined;
      throw error;
    });
  }
  return databaseInitialization;
}
