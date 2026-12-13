import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { User } from '../models/waste.js';
import { Wallet, Transaction, Reward, Redemption, transactionTypes } from '../models/rewards.js';
import { choice, date, dateFilter, fail, id, number, pageOf, search, send, text } from '../utils/http.js';
import { removeFiles, withUploads } from '../middleware/upload.js';
import { notify } from '../utils/notifications.js';

export async function getWallet(req, res) {
  // Read the customer wallet, its latest transactions, and current catalogue items.
  const filter = { userId: req.user._id };
  const [wallet, recentTransactions, rewards] = await Promise.all([
    Wallet.findOne(filter),
    Transaction.find(filter).sort({ createdAt: -1 }).limit(5),
    Reward.find(availableRewards()).sort({ requiredPoints: 1 }).limit(4)
  ]);
  if (!wallet) fail(404, 'Wallet not found.');
  send(res, { wallet, recentTransactions, rewards });
}

export async function listTransactions(req, res) {
  const filter = dateFilter(req.query);
  if (req.user.role !== 'admin') filter.userId = req.user._id;
  else if (req.query.userId) filter.userId = id(req.query.userId);
  if (req.query.direction) filter.direction = choice(req.query.direction, ['credit', 'debit'], 'direction');
  if (req.query.type) filter.transactionType = choice(req.query.type, transactionTypes, 'transaction type');
  if (req.query.search) {
    const term = search(req.query.search);
    filter.$or = [{ transactionReference: term }, { description: term }];
    if (mongoose.isObjectIdOrHexString(req.query.search)) filter.$or.push({ _id: req.query.search });
  }
  send(res, await pageOf(Transaction, filter, req.query, [{ path: 'userId', select: 'name email' }, { path: 'adjustedBy', select: 'name' }]));
}

export async function getTransaction(req, res) {
  // Retrieve a single wallet entry belonging to the signed-in customer.
  const transaction = await Transaction.findOne({ _id: id(req.params.id), userId: req.user._id });
  if (!transaction) fail(404, 'Transaction not found.');
  send(res, transaction);
}

function visibleRewards() {
  return { isActive: true, $or: [{ expiryDate: null }, { expiryDate: { $gte: new Date() } }] };
}

function availableRewards() {
  return { ...visibleRewards(), availableQuantity: { $gt: 0 } };
}

export async function listRewards(req, res) {
  send(res, await pageOf(Reward, visibleRewards(), req.query));
}

export async function getReward(req, res) {
  // Fetch an active reward to show its current stock, terms, and cost.
  const reward = await Reward.findOne({ _id: id(req.params.id), ...visibleRewards() });
  if (!reward) fail(404, 'Reward not found.');
  send(res, reward);
}

export async function redeemReward(req, res) {
  const rewardId = id(req.params.id);
  const voucher = 'ECO-DEMO-' + randomBytes(8).toString('hex').toUpperCase();
  const redemption = await mongoose.connection.transaction(async session => {
    // Reserve one reward in stock. A rollback restores it if the wallet debit fails.
    const reward = await Reward.findOneAndUpdate({ _id: rewardId, ...availableRewards() }, { $inc: { availableQuantity: -1 } }, { returnDocument: 'after', session });
    if (!reward) fail(409, 'This reward is sold out or unavailable.');
    // Debit the customer wallet only when the current balance covers the reward.
    const wallet = await Wallet.findOneAndUpdate({ userId: req.user._id, balance: { $gte: reward.requiredPoints } }, {
      $inc: { balance: -reward.requiredPoints, totalRedeemed: reward.requiredPoints }
    }, { returnDocument: 'after', session });
    if (!wallet) fail(409, 'You do not have enough points for this reward.');
    // Store a voucher and its matching debit while the reservation is still transactional.
    const [redemption] = await Redemption.create([{
      userId: req.user._id, rewardId, rewardName: reward.name, pointsUsed: reward.requiredPoints,
      voucherCode: voucher, expiryDate: reward.expiryDate
    }], { session });
    await Transaction.create([{
      userId: req.user._id, walletId: wallet._id, transactionType: 'Reward Redemption', direction: 'debit',
      points: reward.requiredPoints, description: reward.name, referenceId: redemption._id, referenceType: 'Redemption',
      transactionReference: 'REDEEM-' + redemption._id
    }], { session });
    await notify([req.user._id], 'Demo reward redeemed', reward.name + ' voucher: ' + voucher, 'wallet', redemption._id, session);
    return redemption;
  });
  send(res, redemption, 'Reward redeemed.', 201);
}

export async function listRedemptions(req, res) {
  const filter = dateFilter(req.query);
  if (req.user.role !== 'admin') filter.userId = req.user._id;
  if (req.query.search) {
    const term = search(req.query.search);
    filter.$or = [{ rewardName: term }, { voucherCode: term }];
  }
  send(res, await pageOf(Redemption, filter, req.query, [{ path: 'userId', select: 'name email' }]));
}

export async function adminRewards(req, res) {
  send(res, await pageOf(Reward, req.query.search ? { name: search(req.query.search) } : {}, req.query));
}

export async function saveReward(req, res) {
  const body = req.body;
  const fields = {
    name: text(body.name, 'Reward name', true, 120),
    description: text(body.description, 'Description', true),
    terms: text(body.terms, 'Terms', true),
    requiredPoints: number(body.requiredPoints, 'required points', 1, true),
    availableQuantity: number(body.availableQuantity, 'available quantity', 0, true),
    expiryDate: body.expiryDate ? new Date(date(body.expiryDate, true) + 'T23:59:59.999+05:30') : null,
    isActive: body.isActive !== false && body.isActive !== 'false'
  };
  let oldImage;
  const reward = await withUploads(req.files, 'rewards', async images => {
    if (images.length) fields.image = images[0];
    // Create a catalogue reward or update the specified one and obtain its prior image.
    if (!req.params.id) return Reward.create(fields);
    const previous = await Reward.findByIdAndUpdate(id(req.params.id), fields, { runValidators: true });
    if (!previous) fail(404, 'Reward not found.');
    oldImage = previous.image;
    return { ...previous.toObject(), ...fields };
  });
  if (req.files?.length) await removeFiles([oldImage]);
  send(res, reward, 'Reward saved.', req.params.id ? 200 : 201);
}

export async function deactivateReward(req, res) {
  // Remove the reward from the catalogue while keeping historical redemptions valid.
  const reward = await Reward.findByIdAndUpdate(id(req.params.id), { isActive: false }, { returnDocument: 'after' });
  if (!reward) fail(404, 'Reward not found.');
  send(res, reward, 'Reward deactivated.');
}

export async function adjustWallet(req, res) {
  const userId = id(req.body.userId, 'customer ID');
  const direction = choice(req.body.direction, ['credit', 'debit'], 'direction');
  const points = number(req.body.points, 'points', 1, true);
  const description = text(req.body.reason, 'Reason', true);
  const result = await mongoose.connection.transaction(async session => {
    // Confirm the account belongs to a customer and condition negative adjustments on balance.
    if (!(await User.exists({ _id: userId, role: 'customer' }).session(session))) fail(404, 'Customer not found.');
    const filter = { userId };
    if (direction === 'debit') filter.balance = { $gte: points };
    const wallet = await Wallet.findOneAndUpdate(filter, { $inc: { balance: direction === 'credit' ? points : -points } }, { returnDocument: 'after', session });
    if (!wallet) fail(409, 'Wallet has insufficient points or is unavailable.');
    // Document every manual adjustment with the administrator and their reason.
    const [transaction] = await Transaction.create([{
      userId, walletId: wallet._id, transactionType: 'Admin Adjustment', direction, points, description,
      transactionReference: 'ADJUST-' + randomBytes(12).toString('hex').toUpperCase(), adjustedBy: req.user._id
    }], { session });
    await notify([userId], 'Wallet adjustment', description, 'wallet', transaction._id, session);
    return { wallet, transaction };
  });
  send(res, result, 'Wallet adjusted.', 201);
}
