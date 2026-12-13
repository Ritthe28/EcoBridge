import 'dotenv/config';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { User } from '../models/waste.js';
import { email, mobile, text } from '../utils/http.js';

try {
  const password = process.env.ADMIN_PASSWORD || '';
  if (password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set ADMIN_PASSWORD to at least 12 characters and no more than 72 bytes.');
  }
  const adminEmail = email(process.env.ADMIN_EMAIL);
  const name = text(process.env.ADMIN_NAME, 'Admin name', true, 100);
  const phone = mobile(process.env.ADMIN_MOBILE);
  if (!(await connectDB())) throw new Error('Set MONGODB_URI before creating an administrator.');
  await User.init();
  // Create a distinct administrator account without promoting an existing account.
  if (await User.exists({ email: adminEmail })) throw new Error('That email is already registered.');
  await User.create({
    name, email: adminEmail, mobile: phone, password: await bcrypt.hash(password, 12),
    role: 'admin', approvalStatus: 'approved'
  });
  console.log('Administrator created.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
