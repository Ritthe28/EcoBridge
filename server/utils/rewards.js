import { Transaction, Wallet } from '../models/rewards.js';
import { fail } from './http.js';

export async function addRewardPoints(pickup, record, rate, session) {
  if (record.rewardCredited) return record.rewardPoints;
  const points = Math.round(record.recycledWeight * rate);
  if (points > 0) {
    // Credit the customer wallet in the same transaction as recycling and its unique ledger entry.
    const wallet = await Wallet.findOneAndUpdate({ userId: pickup.userId }, { $inc: { balance: points, totalEarned: points } }, { returnDocument: 'after', session });
    if (!wallet) fail(409, 'The customer wallet could not be found.');
    // Use the recycling record ID as the only valid reference for this credit.
    await Transaction.create([{
      userId: pickup.userId, walletId: wallet._id, transactionType: 'Recycling Reward', direction: 'credit',
      points, appliedRewardRate: rate, description: 'Verified recycling for ' + pickup.trackingId,
      referenceId: record._id, referenceType: 'RecyclingRecord', transactionReference: 'RECYCLE-' + record._id
    }], { session });
  }
  record.rewardPoints = points;
  record.rewardCredited = true;
  return points;
}
