import { Pickup, RecyclingCentre, RecyclingRecord, User, Waste, approvals } from '../models/waste.js';
import { Transaction, Wallet } from '../models/rewards.js';
import { PlatformSettings } from '../models/community.js';
import { choice, date, fail, id, pageOf, sameId, search, send } from '../utils/http.js';
import { notify } from '../utils/notifications.js';
import { pickupSummary, recyclerCentre } from '../utils/pickups.js';

const round = value => Number(value.toFixed(3));
const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);

export async function publicStatistics(req, res) {
  // Count real accounts, completed pickups, approved centres and earned rewards for the homepage.
  const [users, pickups, records, credits, centres] = await Promise.all([
    User.countDocuments(),
    Pickup.countDocuments({ status: 'Completed' }),
    RecyclingRecord.find({ status: 'Completed' }).select('recycledWeight'),
    Transaction.find({ transactionType: 'Recycling Reward', status: 'Completed' }).select('points'),
    RecyclingCentre.countDocuments({ approvalStatus: 'approved', isActive: true })
  ]);
  send(res, { users, pickups, weight: round(sum(records, 'recycledWeight')), points: sum(credits, 'points'), centres });
}

export async function customerOverview(req, res) {
  const filter = { userId: req.user._id };
  // Count this customer’s waste and pickups, and load recent activity and wallet totals.
  const [waste, pickups, wallet, recentPickups, recentTransactions, recycled] = await Promise.all([
    Waste.countDocuments(filter), Pickup.find(filter).select('status'), Wallet.findOne(filter),
    Pickup.find(filter).select('trackingId status preferredDate totalReward createdAt').sort({ createdAt: -1 }).limit(5),
    Transaction.find(filter).sort({ createdAt: -1 }).limit(5),
    Waste.find({ ...filter, recycledWeight: { $gt: 0 } }).select('recycledWeight productName updatedAt').sort({ updatedAt: -1 })
  ]);
  const completed = pickups.filter(pickup => pickup.status === 'Completed').length;
  send(res, {
    waste, completed, pending: pickups.filter(pickup => !['Completed', 'Cancelled', 'Rejected'].includes(pickup.status)).length,
    weight: round(sum(recycled, 'recycledWeight')), totalEarned: wallet?.totalEarned || 0, balance: wallet?.balance || 0,
    recentPickups, recentTransactions, recentWaste: recycled.slice(0, 5)
  });
}

export async function adminDashboard(req, res) {
  // Read small sets of summary fields to count accounts and calculate platform-wide totals.
  const [users, centres, waste, pickups, credits, recentPickups, records] = await Promise.all([
    User.find().select('role'), RecyclingCentre.countDocuments(), Waste.find().select('verifiedWeight'),
    Pickup.find().select('status'), Transaction.find({ transactionType: { $in: ['Recycling Reward', 'Reward Redemption'] } }).select('points transactionType'),
    Pickup.find().populate(pickupSummary).sort({ createdAt: -1 }).limit(6), RecyclingRecord.find({ status: 'Completed' }).select('recycledWeight')
  ]);
  send(res, {
    customers: users.filter(user => user.role === 'customer').length, collectors: users.filter(user => user.role === 'collector').length,
    recyclers: users.filter(user => user.role === 'recycler').length, centres, waste: waste.length,
    pending: pickups.filter(pickup => pickup.status === 'Pending').length,
    active: pickups.filter(pickup => !['Pending', 'Rejected', 'Cancelled', 'Completed'].includes(pickup.status)).length,
    completed: pickups.filter(pickup => pickup.status === 'Completed').length, collectedWeight: round(sum(waste, 'verifiedWeight')),
    weight: round(sum(records, 'recycledWeight')), points: sum(credits.filter(transaction => transaction.transactionType === 'Recycling Reward'), 'points'),
    redeemed: sum(credits.filter(transaction => transaction.transactionType === 'Reward Redemption'), 'points'), recentPickups
  });
}

export async function impact(req, res) {
  const filters = { status: 'Completed' };
  const pickupFilter = {};
  if (req.user.role === 'customer') pickupFilter.userId = req.user._id;
  if (req.user.role === 'recycler') {
    const centre = await recyclerCentre(req.user);
    pickupFilter.recyclingCentreId = centre._id;
  }
  if (req.query.from || req.query.to) {
    filters.recyclingDate = {};
    if (req.query.from) filters.recyclingDate.$gte = new Date(date(req.query.from, true) + 'T00:00:00+05:30');
    if (req.query.to) filters.recyclingDate.$lte = new Date(date(req.query.to, true) + 'T23:59:59.999+05:30');
    if (filters.recyclingDate.$gte > filters.recyclingDate.$lte) fail(400, 'The end date must follow the start date.');
  }
  // Load pickups in the current role’s scope, then use their IDs to retrieve waste and verified outcomes.
  const pickups = await Pickup.find(pickupFilter).select('userId status');
  const pickupIds = pickups.map(pickup => pickup._id);
  const [records, collected, settings] = await Promise.all([
    RecyclingRecord.find({ ...filters, pickupId: { $in: pickupIds } }).populate([
      { path: 'wasteId', select: 'categoryId', populate: { path: 'categoryId', select: 'name' } },
      { path: 'recyclingCentreId', select: 'name' }
    ]),
    Waste.find({ activePickupId: { $in: pickupIds }, collectionAccepted: true }).select('verifiedWeight categoryId').populate('categoryId', 'name'),
    PlatformSettings.findOne({ key: 'platform' })
  ]);
  const categories = {};
  const months = {};
  const centres = {};
  const collectedCategories = {};
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' });
  for (const record of records) {
    const category = record.wasteId?.categoryId?.name || 'Other';
    const month = formatter.format(record.recyclingDate);
    const centre = record.recyclingCentreId?.name || 'Centre';
    categories[category] = (categories[category] || 0) + record.recycledWeight;
    months[month] = (months[month] || 0) + record.recycledWeight;
    centres[centre] = (centres[centre] || 0) + record.recycledWeight;
  }
  for (const item of collected) {
    const category = item.categoryId?.name || 'Other';
    collectedCategories[category] = (collectedCategories[category] || 0) + item.verifiedWeight;
  }
  const series = object => Object.entries(object).sort(([first], [second]) => first.localeCompare(second)).map(([name, weight]) => ({ name, weight: round(weight) }));
  const positive = records.filter(record => record.recycledWeight > 0);
  const weight = round(sum(records, 'recycledWeight'));
  const recordedPickupIds = new Set(records.map(record => String(record.pickupId)));
  const completed = pickups.filter(pickup => pickup.status === 'Completed' && recordedPickupIds.has(String(pickup._id))).length;
  const badgeWeights = settings?.badgeWeights || [5, 25, 50, 100];
  const badges = [
    { name: 'First Recycler', requirement: 'First successful pickup', earned: positive.some(record => pickups.some(pickup => sameId(pickup._id, record.pickupId) && pickup.status === 'Completed')) },
    ...['Eco Beginner', 'Green Contributor', 'Eco Warrior', 'Sustainability Champion'].map((name, index) => ({
      name, requirement: badgeWeights[index] + ' kg recycled', earned: weight >= badgeWeights[index]
    }))
  ];
  send(res, {
    weight, completed, items: sum(positive, 'recycledQuantity'),
    collected: round(sum(collected, 'verifiedWeight')), rejected: round(sum(records, 'rejectedWeight')),
    participants: new Set(pickups.map(pickup => String(pickup.userId))).size,
    categories: series(categories), months: series(months), centres: series(centres), collectedCategories: series(collectedCategories), badges
  });
}

export async function listUsers(req, res) {
  const filter = { role: { $ne: 'admin' } };
  if (req.query.role) filter.role = choice(req.query.role, ['customer', 'collector', 'recycler'], 'role');
  if (req.query.status) filter.status = choice(req.query.status, ['active', 'inactive'], 'account status');
  if (req.query.approval) filter.approvalStatus = choice(req.query.approval, approvals, 'approval status');
  if (req.query.search) {
    const term = search(req.query.search);
    filter.$or = [{ name: term }, { email: term }, { mobile: term }, { 'address.city': term }];
  }
  send(res, await pageOf(User, filter, req.query, [{ path: 'recyclingCentreId', select: 'name approvalStatus isActive' }]));
}

export async function getUser(req, res) {
  // Load a selected account and recent related activity without authentication secrets.
  const user = await User.findOne({ _id: id(req.params.id), role: { $ne: 'admin' } }).populate('recyclingCentreId', 'name approvalStatus isActive');
  if (!user) fail(404, 'Account not found.');
  const filter = { userId: user._id };
  const pickupFilter = user.role === 'customer' ? filter : user.role === 'collector' ? { collectorId: user._id } : { recyclingCentreId: user.recyclingCentreId?._id || null };
  const [waste, pickups, wallet, transactions, records, collected, assigned, completed] = await Promise.all([
    user.role === 'customer' ? Waste.find(filter).sort({ createdAt: -1 }).limit(10) : [],
    user.role === 'recycler' && !user.recyclingCentreId ? [] : Pickup.find(pickupFilter).select('trackingId status preferredDate').sort({ createdAt: -1 }).limit(10),
    user.role === 'customer' ? Wallet.findOne(filter) : null,
    user.role === 'customer' ? Transaction.find(filter).sort({ createdAt: -1 }).limit(10) : [],
    user.role === 'recycler' ? RecyclingRecord.find({ recyclerId: user._id }).sort({ createdAt: -1 }).limit(10) : [],
    user.role === 'collector' ? Pickup.find({ ...pickupFilter, collectedAt: { $ne: null } }).populate('wasteIds', 'verifiedWeight').select('wasteIds') : [],
    user.role === 'collector' ? Pickup.countDocuments(pickupFilter) : 0,
    user.role === 'collector' ? Pickup.countDocuments({ ...pickupFilter, status: 'Completed' }) : 0
  ]);
  send(res, { user, waste, pickups, wallet, transactions, records, assigned, completed, collectedWeight: round(sum(collected.flatMap(pickup => pickup.wasteIds), 'verifiedWeight')) });
}

export async function changeAccountStatus(req, res) {
  const approval = req.route.path.endsWith('/approval');
  const key = approval ? 'approvalStatus' : 'status';
  const value = choice(req.body[key], approval ? approvals : ['active', 'inactive'], key);
  const role = approval ? { $in: ['collector', 'recycler'] } : { $ne: 'admin' };
  // Update approval or activation for a non-administrator account.
  const user = await User.findOneAndUpdate({ _id: id(req.params.id), role }, { [key]: value }, { returnDocument: 'after' });
  if (!user) fail(404, 'Account not found.');
  await notify([user._id], 'Account updated', approval ? 'Approval: ' + value : 'Account status: ' + value, 'account', user._id);
  send(res, user, 'Account updated.');
}
