import 'dotenv/config';
import { app } from './app.js';
import { connectDB } from './config/db.js';
import mongoose from 'mongoose';

app.get("/",(req,res)=>{
  res.send("hello ewaste backend is running")
})

try {
  const connected = await connectDB();
  if (!connected) console.log('MONGODB_URI is unset. Database features are unavailable.');
  if (process.env.NODE_ENV === 'production' && (!connected || (process.env.JWT_SECRET || '').length < 32)) {
    throw new Error('Production requires MongoDB and a JWT secret of at least 32 characters.');
  }
  if (connected) {
    // Ensure unique indexes exist before accepting registrations or transactional writes.
    await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()));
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
