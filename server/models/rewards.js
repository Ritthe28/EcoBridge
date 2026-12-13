import mongoose from 'mongoose';
import { ref, amount, imageFields } from './waste.js';

const { Schema, model } = mongoose;
export const transactionTypes = ['Recycling Reward', 'Reward Redemption', 'Redemption Refund', 'Admin Adjustment'];

export const Wallet = model('Wallet', new Schema({
  userId: ref('User', { required: true, unique: true }),
  balance: amount(),
  totalEarned: amount(),
  totalRedeemed: amount()
}, { timestamps: true }));

export const Transaction = model('Transaction', new Schema({
  userId: ref('User', { required: true, index: true }),
  walletId: ref('Wallet', { required: true }),
  transactionType: { type: String, enum: transactionTypes, required: true },
  direction: { type: String, enum: ['credit', 'debit'], required: true },
  points: amount({ required: true }),
  description: String,
  referenceId: Schema.Types.ObjectId,
  referenceType: String,
  transactionReference: { type: String, unique: true, required: true },
  appliedRewardRate: Number,
  status: { type: String, default: 'Completed' },
  adjustedBy: ref('User')
}, { timestamps: true }));

export const Reward = model('Reward', new Schema({
  name: { type: String, required: true, trim: true },
  description: String,
  image: imageFields,
  requiredPoints: amount({ min: 1, required: true }),
  availableQuantity: amount(),
  expiryDate: Date,
  terms: String,
  isActive: { type: Boolean, default: true }
}, { timestamps: true }));

export const Redemption = model('Redemption', new Schema({
  userId: ref('User', { required: true, index: true }),
  rewardId: ref('Reward', { required: true }),
  rewardName: String,
  pointsUsed: amount(),
  voucherCode: { type: String, unique: true, required: true },
  redemptionDate: { type: Date, default: Date.now },
  expiryDate: Date,
  status: { type: String, default: 'Issued' }
}, { timestamps: true }));
