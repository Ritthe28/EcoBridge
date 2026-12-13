import mongoose from 'mongoose';

// Let offline development serve the UI and expose database readiness.
mongoose.set('bufferCommands', false);

export async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) return false;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return true;
}
