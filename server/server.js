import 'dotenv/config';
import { app } from './app.js';
import { initializeDatabase } from './config/db.js';
import mongoose from 'mongoose';

try {
  const connected = await initializeDatabase();
  if (!connected) console.log('MONGODB_URI is unset. Database features are unavailable.');
  if (process.env.NODE_ENV === 'production' && (!connected || (process.env.JWT_SECRET || '').length < 32)) {
    throw new Error('Production requires MongoDB and a JWT secret of at least 32 characters.');
  }
  const port = Number(process.env.PORT) || 5000;
  app.listen(port, process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'), () => {
    console.log(`EcoBridge API listening on port ${port}`);
  });
} catch (error) {
  console.error('EcoBridge could not start:', error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
}
