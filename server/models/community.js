import mongoose from 'mongoose';
import { ref, amount, imageFields } from './waste.js';

const { Schema, model } = mongoose;
export const ticketStatuses = ['Open', 'In Progress', 'Resolved', 'Closed'];
export const issueCategories = ['Pickup issue', 'Collector issue', 'Recycling issue', 'Reward issue', 'Wallet issue', 'Account issue', 'Other issue'];

export const Notification = model('Notification', new Schema({
  userId: ref('User', { required: true, index: true }),
  title: String,
  message: String,
  type: String,
  referenceId: Schema.Types.ObjectId,
  isRead: { type: Boolean, default: false }
}, { timestamps: true }));

export const SupportTicket = model('SupportTicket', new Schema({
  userId: ref('User', { index: true }),
  pickupId: ref('Pickup'),
  contactName: String,
  contactEmail: String,
  subject: { type: String, required: true },
  category: { type: String, enum: issueCategories, required: true },
  description: { type: String, required: true },
  attachments: [imageFields],
  replies: [{ userId: ref('User'), message: String, date: Date }],
  status: { type: String, enum: ticketStatuses, default: 'Open' }
}, { timestamps: true }));

export const Feedback = model('Feedback', new Schema({
  userId: ref('User', { required: true, index: true }),
  pickupId: ref('Pickup', { required: true, unique: true }),
  rating: amount({ min: 1, max: 5, required: true }),
  collectionExperience: String,
  recyclingExperience: String,
  comment: String
}, { timestamps: true }));

export const Certificate = model('Certificate', new Schema({
  certificateId: { type: String, unique: true, required: true },
  userId: ref('User', { required: true, index: true }),
  pickupId: ref('Pickup', { required: true, unique: true }),
  customerName: String,
  trackingId: String,
  centreName: String,
  categories: [String],
  recycledWeight: amount(),
  issuedAt: { type: Date, default: Date.now }
}, { timestamps: true }));

export const PlatformSettings = model('PlatformSettings', new Schema({
  key: { type: String, unique: true, default: 'platform' },
  contactEmail: String,
  badgeWeights: { type: [Number], default: [5, 25, 50, 100] }
}, { timestamps: true }));
