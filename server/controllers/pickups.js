import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { Pickup, RecyclingCentre, User, Waste, pickupStatuses, timeSlots } from '../models/waste.js';
import { address, choice, date, dateFilter, fail, id, jsonArray, mobile, pageOf, search, send, text, today } from '../utils/http.js';
import { notifyAdmins } from '../utils/notifications.js';
import { changeStatus, findPickup, history, pickupCode, pickupDetails, pickupScope, pickupSummary, updatePickupAlerts } from '../utils/pickups.js';

const editableStatuses = ['Pending', 'Approved', 'Assigned', 'Scheduled'];
const closedStatuses = ['Collected', 'Delivered to Recycler', 'Recycling in Progress', 'Recycled', 'Completed', 'Cancelled', 'Rejected'];

export async function createPickup(req, res) {
  const body = req.body;
  const wasteIds = jsonArray(body.wasteIds, 'waste items').map(value => id(value, 'waste ID'));
  if (!wasteIds.length || wasteIds.length > 30 || new Set(wasteIds).size !== wasteIds.length) fail(400, 'Choose between one and 30 distinct waste items.');
  const fields = {
    wasteIds, userId: req.user._id, trackingId: pickupCode(),
    pickupAddress: address(body.pickupAddress), customerName: text(body.customerName, 'Customer name', true, 100),
    contactNumber: mobile(body.contactNumber), preferredDate: date(body.preferredDate),
    preferredTime: choice(body.preferredTime, timeSlots, 'time slot'), remarks: text(body.remarks, 'Instructions'),
    statusHistory: [history('Pending', req.user)]
  };

  const pickup = await mongoose.connection.transaction(async session => {
    // Create the pickup and reserve all selected waste in the same transaction.
    const [created] = await Pickup.create([fields], { session });
    const reserved = await Waste.updateMany({ _id: { $in: wasteIds }, userId: req.user._id, status: 'Registered', activePickupId: null }, { activePickupId: created._id, status: 'Pickup requested' }, { session });
    if (reserved.modifiedCount !== wasteIds.length) fail(409, 'One or more items are unavailable for pickup.');
    await updatePickupAlerts(created, 'Pickup requested', session);
    await notifyAdmins('New pickup request', created.trackingId + ' is awaiting approval.', 'pickup', created._id, session);
    return created;
  });
  send(res, pickup, 'Pickup request submitted.', 201);
}

export async function listPickups(req, res) {
  const filter = { ...await pickupScope(req.user), ...dateFilter(req.query) };
  if (req.user.role === 'admin' && req.query.userId) filter.userId = id(req.query.userId);
  if (req.query.status) filter.status = choice(req.query.status, pickupStatuses, 'pickup status');
  if (req.query.section === 'scheduled') filter.status = { $in: ['Assigned', 'Scheduled'] };
  if (req.query.section === 'active') filter.status = { $in: ['Out for Pickup', 'Collected'] };
  if (req.query.section === 'delivered') filter.status = { $in: ['Delivered to Recycler', 'Recycling in Progress', 'Recycled', 'Completed'] };
  if (req.query.section === 'completed') filter.status = 'Completed';
  if (req.pickupSection === 'incoming') {
    filter.status = filter.status || { $in: ['Assigned', 'Scheduled', 'Out for Pickup', 'Collected', 'Delivered to Recycler'] };
    filter.receivedAt = null;
  }
  if (req.query.failed === 'true') filter['issue.reason'] = { $exists: true };
  if (req.query.location) filter.$and = [{ $or: ['city', 'district', 'state', 'pinCode'].map(key => ({ ['pickupAddress.' + key]: search(req.query.location) })) }];
  if (req.query.search) {
    const term = search(req.query.search);
    // Find names in the related user and centre collections for pickup search.
    const [users, centres] = await Promise.all([User.find({ name: term }).select('_id'), RecyclingCentre.find({ name: term }).select('_id')]);
    filter.$or = [{ trackingId: term }, { customerName: term }, { collectorId: { $in: users.map(user => user._id) } }, { recyclingCentreId: { $in: centres.map(centre => centre._id) } }];
    if (mongoose.isObjectIdOrHexString(req.query.search)) filter.$or.push({ _id: req.query.search });
  }
  send(res, await pageOf(Pickup, filter, req.query, pickupSummary));
}

export async function getPickup(req, res) {
  const pickup = await findPickup(req);
  // Include waste, customer, collector, centre and the people who updated this pickup.
  await pickup.populate(pickupDetails);
  send(res, pickup);
}

export async function scanPickup(req, res) {
  const pickup = await findPickup(req, undefined, true);
  // Return the same authorized detail as the regular pickup route.
  await pickup.populate(pickupDetails);
  send(res, pickup);
}

export async function getQrCode(req, res) {
  const pickup = await findPickup(req);
  const qrCode = await QRCode.toDataURL(pickup.trackingId, { width: 260, margin: 2 });
  send(res, { qrCode, trackingId: pickup.trackingId });
}

export async function publicTracking(req, res) {
  // Read tracking progress by its reference while excluding personal and assignment details.
  const trackingId = String(req.params.trackingId).toUpperCase();
  const pickup = await Pickup.findOne({ trackingId }).select('trackingId status statusHistory preferredDate scheduledDate collectedAt completedAt totalReward');
  if (!pickup) fail(404, 'Tracking ID not found.');
  const { statusHistory, status, preferredDate, scheduledDate, collectedAt, completedAt } = pickup;
  send(res, { trackingId, status, preferredDate, scheduledDate, collectedAt, completedAt, rewardCredited: pickup.totalReward > 0, statusHistory: statusHistory.map(({ status, date }) => ({ status, date })) });
}

export async function reschedulePickup(req, res) {
  const preferredDate = date(req.body.preferredDate);
  const preferredTime = choice(req.body.preferredTime, timeSlots, 'time slot');
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (closedStatuses.includes(pickup.status) || (!editableStatuses.includes(pickup.status) && !(req.user.role === 'admin' && pickup.issue?.reason))) fail(409, 'This pickup cannot be rescheduled.');
    pickup.preferredDate = preferredDate;
    pickup.preferredTime = preferredTime;
    pickup.scheduledDate = req.user.role === 'admin' && pickup.collectorId ? preferredDate : undefined;
    if (pickup.issue?.reason) {
      // Clear the failed attempt’s verification before a collector tries again.
      await Waste.updateMany({ activePickupId: pickup._id }, { $unset: {
        verifiedWeight: 1, verifiedQuantity: 1, verifiedCondition: 1, collectionAccepted: 1, rejectionReason: 1, verificationRemarks: 1
      } }, { session });
    }
    pickup.issue = undefined;
    const status = pickup.collectorId ? req.user.role === 'admin' ? 'Scheduled' : 'Assigned' : pickup.status;
    changeStatus(pickup, status, req.user, 'Rescheduled for ' + preferredDate + ', ' + preferredTime);
    // Save the new date and retain the original timeline for audit.
    await pickup.save({ session });
    await updatePickupAlerts(pickup, 'Pickup rescheduled', session);
    return pickup;
  });
  send(res, pickup, 'Pickup rescheduled.');
}

export async function closePickup(req, res) {
  const rejected = req.user.role === 'admin';
  const status = rejected ? 'Rejected' : 'Cancelled';
  const reason = text(req.body?.reason, 'Reason', rejected, 400);
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (!editableStatuses.includes(pickup.status)) fail(409, 'This pickup cannot be ' + status.toLowerCase() + '.');
    pickup.cancellationReason = reason;
    changeStatus(pickup, status, req.user, reason);
    // Save the decision and release the waste items for future pickup requests.
    await pickup.save({ session });
    await Waste.updateMany({ activePickupId: pickup._id }, { activePickupId: null, status: 'Registered' }, { session });
    await updatePickupAlerts(pickup, 'Pickup ' + status.toLowerCase(), session);
    return pickup;
  });
  send(res, pickup, 'Pickup ' + status.toLowerCase() + '.');
}

export async function approvePickup(req, res) {
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (pickup.status !== 'Pending') fail(409, 'Only pending pickups can be approved.');
    changeStatus(pickup, 'Approved', req.user);
    // Write the administrator’s approval and the corresponding notification together.
    await pickup.save({ session });
    await updatePickupAlerts(pickup, 'Pickup approved', session);
    return pickup;
  });
  send(res, pickup, 'Pickup approved.');
}

export async function assignCollector(req, res) {
  const collectorId = id(req.body.collectorId, 'collector ID');
  const recyclingCentreId = id(req.body.recyclingCentreId, 'centre ID');
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (!['Approved', 'Assigned', 'Scheduled'].includes(pickup.status)) fail(409, 'Approve the pickup before assigning it.');
    // Require an approved, active collector and an approved, active centre.
    const collector = await User.exists({ _id: collectorId, role: 'collector', approvalStatus: 'approved', status: 'active' }).session(session);
    const centre = await RecyclingCentre.findOne({ _id: recyclingCentreId, approvalStatus: 'approved', isActive: true }).session(session);
    if (!collector || !centre) fail(400, 'Choose an approved collector and recycling centre.');
    // Ensure the centre owner is eligible and that the centre accepts every pickup category.
    const recycler = await User.exists({ _id: centre.ownerId, role: 'recycler', approvalStatus: 'approved', status: 'active' }).session(session);
    const categories = await Waste.distinct('categoryId', { _id: { $in: pickup.wasteIds } }).session(session);
    if (!recycler || categories.some(category => !centre.acceptedCategories.some(accepted => String(accepted) === String(category)))) {
      fail(400, 'Choose a centre with an approved owner that accepts all pickup categories.');
    }
    const previousCollector = pickup.collectorId;
    pickup.collectorId = collectorId;
    pickup.recyclingCentreId = recyclingCentreId;
    pickup.scheduledDate = undefined;
    changeStatus(pickup, 'Assigned', req.user);
    // Save both assignments so collector and recycler access starts together.
    await pickup.save({ session });
    await updatePickupAlerts(pickup, 'Pickup assignment updated', session, [previousCollector]);
    return pickup;
  });
  send(res, pickup, 'Collector and recycling centre assigned.');
}

export async function collectorDashboard(req, res) {
  // Read this collector’s assignments and the waste weights they have verified.
  const pickups = await Pickup.find({ collectorId: req.user._id }).select('status scheduledDate wasteIds collectedAt');
  const ids = pickups.filter(pickup => pickup.collectedAt).flatMap(pickup => pickup.wasteIds);
  const waste = await Waste.find({ _id: { $in: ids }, collectionAccepted: true }).select('verifiedWeight');
  send(res, {
    assigned: pickups.length, pending: pickups.filter(pickup => pickup.status === 'Assigned').length,
    today: pickups.filter(pickup => pickup.scheduledDate === today() && ['Scheduled', 'Out for Pickup'].includes(pickup.status)).length,
    completed: pickups.filter(pickup => pickup.status === 'Completed').length,
    weight: waste.reduce((total, item) => total + item.verifiedWeight, 0)
  });
}
