import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { User } from '../models/waste.js';
import { Wallet } from '../models/rewards.js';
import { address, choice, email, fail, mobile, send, text } from '../utils/http.js';
import { cookieOptions, jwtSecret, sessionCookie } from '../middleware/auth.js';
import { removeFiles, withUploads } from '../middleware/upload.js';
import { notifyAdmins } from '../utils/notifications.js';

function password(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    fail(400, 'Use at least eight characters and a password no longer than 72 bytes.');
  }
  return value;
}

export async function registerUser(req, res) {
  const body = req.body;
  const role = choice(body.role, ['customer', 'collector', 'recycler'], 'account role');
  const details = {
    role, name: text(body.name, 'Full name', true, 100),
    email: email(body.email), mobile: mobile(body.mobile), address: address(body.address),
    approvalStatus: role === 'customer' ? 'approved' : 'pending'
  };
  const newPassword = password(body.password);
  if (newPassword !== body.confirmPassword) fail(400, 'Passwords must match.');
  // Check for the email before hashing. The unique index also handles concurrent registration.
  if (await User.exists({ email: details.email })) fail(409, 'An account already uses that email.');
  details.password = await bcrypt.hash(newPassword, 12);

  const user = await mongoose.connection.transaction(async session => {
    // Create the account and its wallet together so a customer cannot be left without a wallet.
    const [created] = await User.create([details], { session });
    if (role === 'customer') await Wallet.create([{ userId: created._id }], { session });
    else await notifyAdmins('New ' + role + ' registration', created.name + ' is awaiting approval.', 'account', created._id, session);
    return { id: created._id, role };
  });
  send(res, user, 'Account created. You can now sign in.', 201);
}

export async function loginUser(req, res) {
  const loginEmail = email(req.body.email);
  if (typeof req.body.password !== 'string' || Buffer.byteLength(req.body.password) > 72) {
    fail(401, 'Invalid email or password.');
  }
  // Explicitly include the password hash only for credential verification.
  const user = await User.findOne({ email: loginEmail }).select('+password');
  if (!user || !(await bcrypt.compare(req.body.password, user.password))) fail(401, 'Invalid email or password.');
  if (user.status !== 'active') fail(403, 'This account is inactive.');

  const token = jwt.sign({ role: user.role, startedAt: Date.now() }, jwtSecret(), { subject: String(user._id), expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(sessionCookie, token, { ...cookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 });
  const details = user.toObject();
  delete details.password;
  send(res, details, 'Signed in.');
}

export function logoutUser(req, res) {
  res.clearCookie(sessionCookie, cookieOptions());
  send(res, null, 'Signed out.');
}

export function getProfile(req, res) {
  send(res, req.user);
}

export async function changePassword(req, res) {
  const nextPassword = password(req.body.password);
  if (nextPassword !== req.body.confirmPassword) fail(400, 'Passwords must match.');
  // Read the existing hash to verify the current password before replacing it.
  const user = await User.findById(req.user._id).select('+password');
  if (typeof req.body.currentPassword !== 'string' || Buffer.byteLength(req.body.currentPassword) > 72 || !(await bcrypt.compare(req.body.currentPassword, user.password))) fail(400, 'Current password is incorrect.');
  const hash = await bcrypt.hash(nextPassword, 12);
  // Replace only the hash that was just verified, in case another password change happened.
  const change = await User.updateOne({ _id: user._id, password: user.password }, { password: hash, passwordChangedAt: new Date() });
  if (!change.matchedCount) fail(409, 'The password was already changed. Sign in again.');
  res.clearCookie(sessionCookie, cookieOptions());
  send(res, null, 'Password updated. Sign in with your new password.');
}

export async function updateProfile(req, res) {
  req.user.name = text(req.body.name, 'Full name', true, 100);
  req.user.mobile = mobile(req.body.mobile);
  req.user.address = address(req.body.address);
  // Save only the editable fields on the authenticated user.
  await req.user.save();
  send(res, req.user, 'Profile updated.');
}

export async function updateProfileImage(req, res) {
  if (!req.files?.length) fail(400, 'Choose a profile image.');
  const oldImage = req.user.profileImage;
  await withUploads(req.files, 'profiles', async images => {
    // Replace the profile image only if its previous value still matches.
    const user = await User.findOneAndUpdate({ _id: req.user._id, 'profileImage.publicId': oldImage?.publicId ?? null }, { profileImage: images[0] }, { returnDocument: 'after' });
    if (!user) fail(409, 'The profile image changed. Refresh and try again.');
    req.user = user;
  });
  await removeFiles([oldImage]);
  send(res, req.user, 'Profile image updated.');
}
