import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { Pickup, RecyclingRecord, Waste } from '../models/waste.js';
import { Certificate } from '../models/community.js';
import { dateFilter, fail, id, jsonArray, number, pageOf, search, send, text } from '../utils/http.js';
import { withUploads } from '../middleware/upload.js';
import { changeStatus, findPickup, history, recyclerCentre, updatePickupAlerts } from '../utils/pickups.js';
import { notify, notifyAdmins } from '../utils/notifications.js';
import { addRewardPoints } from '../utils/rewards.js';

const recordDetails = [
  { path: 'pickupId', select: 'trackingId status completedAt' },
  { path: 'wasteId', select: 'productName verifiedWeight verifiedQuantity categoryId', populate: { path: 'categoryId', select: 'name' } },
  { path: 'recyclerId', select: 'name' },
  { path: 'recyclingCentreId', select: 'name address' }
];

export async function recyclerDashboard(req, res) {
  // Return zeroes before a recycler has submitted a centre.
  let centre;
  try { centre = await recyclerCentre(req.user); }
  catch (error) { if (error.status !== 403) throw error; }
  const data = { received: 0, pending: 0, progress: 0, completed: 0, weight: 0 };
  if (centre) {
    // Count receipts and total verified work at this recycler’s centre.
    const [received, records] = await Promise.all([
      Pickup.countDocuments({ recyclingCentreId: centre._id, receivedAt: { $ne: null } }),
      RecyclingRecord.find({ recyclingCentreId: centre._id }).select('status recycledWeight')
    ]);
    data.received = received;
    data.pending = records.filter(record => record.status === 'Received').length;
    data.progress = records.filter(record => record.status === 'In Progress').length;
    data.completed = records.filter(record => record.status === 'Completed').length;
    data.weight = records.reduce((total, record) => total + record.recycledWeight, 0);
  }
  send(res, data);
}

export async function listRecords(req, res) {
  const filter = dateFilter(req.query);
  if (req.user.role === 'recycler') filter.recyclingCentreId = (await recyclerCentre(req.user))._id;
  if (req.query.status) filter.status = text(req.query.status, 'Status');
  if (req.query.pickupId) filter.pickupId = id(req.query.pickupId);
  if (req.query.search) {
    const term = search(req.query.search);
    // Match record names through the related waste, centre, recycler and pickup collections.
    const [wasteIds, pickupIds, centreIds, recyclerIds] = await Promise.all([
      mongoose.model('Waste').distinct('_id', { productName: term }),
      mongoose.model('Pickup').distinct('_id', { trackingId: term }),
      mongoose.model('RecyclingCentre').distinct('_id', { name: term }),
      mongoose.model('User').distinct('_id', { name: term, role: 'recycler' })
    ]);
    filter.$or = [{ wasteId: { $in: wasteIds } }, { pickupId: { $in: pickupIds } }, { recyclingCentreId: { $in: centreIds } }, { recyclerId: { $in: recyclerIds } }];
  }
  send(res, await pageOf(RecyclingRecord, filter, req.query, recordDetails));
}

export async function receiveWaste(req, res) {
  req.params.id = id(req.body.pickupId, 'pickup ID');
  const received = jsonArray(req.body.items, 'receipt details');
  const pickup = await withUploads(req.files, 'recycling-proof', images => mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (pickup.status !== 'Delivered to Recycler' || pickup.receivedAt) fail(409, 'Only unreceived deliveries can be confirmed.');
    // Read accepted items and verified collector weights for this delivery.
    const items = await Waste.find({ activePickupId: pickup._id, collectionAccepted: true }).session(session);
    if (items.length !== received.length || new Set(received.map(item => item.wasteId)).size !== items.length) fail(400, 'Provide receipt details for every accepted item.');
    const records = items.map(item => {
      const receipt = received.find(value => String(item._id) === value.wasteId);
      if (!receipt) fail(400, 'A receipt item does not belong to this pickup.');
      const receivedWeight = number(receipt.weight, 'received weight');
      const discrepancy = text(receipt.discrepancy, 'Discrepancy explanation', receivedWeight !== item.verifiedWeight);
      return {
        pickupId: pickup._id, wasteId: item._id, recyclerId: req.user._id, recyclingCentreId: pickup.recyclingCentreId,
        receivedWeight, discrepancy, receiptProof: images
      };
    });
    pickup.receivedAt = new Date();
    pickup.statusHistory.push(history(pickup.status, req.user, 'Recycling centre confirmed receipt.'));
    // Save the receipt and create exactly one recycling record per accepted waste item.
    await pickup.save({ session });
    await RecyclingRecord.insertMany(records, { session });
    await Waste.updateMany({ activePickupId: pickup._id, collectionAccepted: true }, { status: 'Received' }, { session });
    await updatePickupAlerts(pickup, 'Recycler confirmed receipt', session);
    if (records.some(record => record.discrepancy)) await notifyAdmins('Waste discrepancy reported', pickup.trackingId + ' has a discrepancy at receipt.', 'pickup', pickup._id, session);
    return pickup;
  }));
  send(res, pickup, 'Waste receipt confirmed.', 201);
}

async function findRecord(req, session) {
  const centre = await recyclerCentre(req.user, session);
  // Find a recycling record only inside the signed-in recycler’s centre.
  const record = await RecyclingRecord.findOne({ _id: id(req.params.id, 'recycling record ID'), recyclingCentreId: centre._id }).session(session || null);
  if (!record) fail(404, 'Recycling record not found.');
  return record;
}

export async function getRecord(req, res) {
  // Administrators can inspect any record, while recyclers are limited to their centre.
  const record = req.user.role === 'admin' ? await RecyclingRecord.findById(id(req.params.id)) : await findRecord(req);
  if (!record) fail(404, 'Recycling record not found.');
  // Load pickup and waste information for the recycler’s record view.
  await record.populate(recordDetails);
  send(res, record);
}

export async function startRecycling(req, res) {
  const record = await mongoose.connection.transaction(async session => {
    const record = await findRecord(req, session);
    if (record.status !== 'Received') fail(409, 'Only a received item can start recycling.');
    // Load the parent pickup to advance it when the first item starts.
    const pickup = await Pickup.findById(record.pickupId).session(session);
    record.status = 'In Progress';
    record.progress = text(req.body?.progress, 'Recycling progress');
    if (pickup.status === 'Delivered to Recycler') changeStatus(pickup, 'Recycling in Progress', req.user);
    else pickup.increment();
    // Save the start on the pickup, record, and waste item.
    await pickup.save({ session });
    await record.save({ session });
    await Waste.updateOne({ _id: record.wasteId }, { status: 'Recycling in Progress' }, { session });
    await updatePickupAlerts(pickup, 'Recycling started', session);
    return record;
  });
  send(res, record, 'Recycling started.');
}

export async function updateProgress(req, res) {
  const record = await findRecord(req);
  if (record.status !== 'In Progress') fail(409, 'Start recycling before adding progress.');
  const progress = text(req.body.progress, 'Recycling progress', true);
  // Update progress only while the record is still being recycled.
  const updated = await RecyclingRecord.findOneAndUpdate({ _id: record._id, status: 'In Progress' }, { progress }, { returnDocument: 'after' });
  if (!updated) fail(409, 'This recycling record changed. Refresh and try again.');
  send(res, updated, 'Recycling progress saved.');
}

async function finishPickup(pickup, user, session) {
  // Summarize completed recycling records for the pickup and its acknowledgement.
  const records = await RecyclingRecord.find({ pickupId: pickup._id }).populate({ path: 'wasteId', select: 'categoryId', populate: { path: 'categoryId', select: 'name' } }).session(session);
  if (records.some(record => record.status !== 'Completed')) return;
  const recycled = records.filter(record => record.recycledWeight > 0);
  pickup.totalReward = records.reduce((sum, record) => sum + record.rewardPoints, 0);
  pickup.completedAt = new Date();
  changeStatus(pickup, 'Recycled', user, recycled.length ? 'Recycling records verified.' : 'No recyclable material recovered.');
  changeStatus(pickup, 'Completed', user, pickup.totalReward ? pickup.totalReward + ' reward points credited.' : 'Recycling closed.');
  if (recycled.length) {
    // Store a certificate snapshot once so later profile or category changes do not rewrite it.
    await pickup.populate({ path: 'recyclingCentreId', select: 'name' });
    await Certificate.create([{
      certificateId: 'ECO-CERT-' + randomBytes(8).toString('hex').toUpperCase(), pickupId: pickup._id,
      userId: pickup.userId, customerName: pickup.customerName, centreName: pickup.recyclingCentreId.name,
      trackingId: pickup.trackingId, categories: [...new Set(recycled.map(record => record.wasteId.categoryId.name))],
      recycledWeight: recycled.reduce((sum, record) => sum + record.recycledWeight, 0)
    }], { session });
    pickup.depopulate('recyclingCentreId');
  }
  // Close the pickup after the final waste record is complete.
  await pickup.save({ session });
  await updatePickupAlerts(pickup, 'Recycling completed', session);
}

export async function completeRecycling(req, res) {
  const recycledWeight = number(req.body.recycledWeight, 'recycled weight');
  const rejectedWeight = number(req.body.rejectedWeight, 'rejected weight');
  const recyclingMethod = text(req.body.recyclingMethod, 'Recycling method', recycledWeight > 0);
  const recoveredMaterials = text(req.body.recoveredMaterials, 'Recovered materials');
  const remarks = text(req.body.remarks, 'Remarks', recycledWeight === 0);
  const record = await withUploads(req.files, 'recycling-proof', images => mongoose.connection.transaction(async session => {
    const record = await findRecord(req, session);
    if (record.status !== 'In Progress') fail(409, 'Only a record in progress can be completed.');
    if (recycledWeight + rejectedWeight - record.receivedWeight > 0.00000001) fail(400, 'Recycled and rejected weight cannot exceed received weight.');
    // Lock completion to this pickup and get the item's current category reward rate.
    const pickup = await Pickup.findById(record.pickupId).session(session);
    const waste = await Waste.findById(record.wasteId).populate('categoryId', 'pointsPerKg').session(session);
    let recycledQuantity = 0;
    if (recycledWeight > 0) {
      const defaultQuantity = recycledWeight === record.receivedWeight ? waste.verifiedQuantity : undefined;
      const receivedQuantity = req.body.recycledQuantity === '' ? undefined : req.body.recycledQuantity;
      recycledQuantity = number(receivedQuantity ?? defaultQuantity, 'recycled item quantity', 1, true, waste.verifiedQuantity);
    }
    pickup.increment();
    await pickup.save({ session });
    Object.assign(record, { recycledWeight, rejectedWeight, recycledQuantity, recyclingMethod, recoveredMaterials, remarks, proofImages: images, recyclingDate: new Date(), status: 'Completed' });
    const points = await addRewardPoints(pickup, record, waste.categoryId.pointsPerKg, session);
    waste.recycledWeight = recycledWeight;
    waste.finalReward = points;
    waste.status = recycledWeight > 0 ? 'Recycled' : 'Rejected';
    // Commit the verified result and the waste item’s final status with the wallet transaction.
    await record.save({ session });
    await waste.save({ session });
    if (points > 0) await notify([pickup.userId], 'Reward points credited', points + ' points earned for ' + waste.productName + '.', 'wallet', pickup._id, session);
    await finishPickup(pickup, req.user, session);
    return record;
  }));
  send(res, record, 'Recycling completed.');
}
