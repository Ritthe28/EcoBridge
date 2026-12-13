import mongoose from 'mongoose';
import { Waste, conditions, issueReasons } from '../models/waste.js';
import { choice, fail, id, jsonArray, number, send, text, today } from '../utils/http.js';
import { removeFiles, withUploads } from '../middleware/upload.js';
import { notifyAdmins } from '../utils/notifications.js';
import { changeStatus, findPickup, history, updatePickupAlerts } from '../utils/pickups.js';

export async function updatePickupStatus(req, res) {
  const target = choice(req.body.status, ['Scheduled', 'Out for Pickup'], 'pickup status');
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if ((target === 'Scheduled' && pickup.status !== 'Assigned') || (target === 'Out for Pickup' && pickup.status !== 'Scheduled')) fail(409, 'That pickup status change is unavailable.');
    if (target === 'Scheduled') {
      if (pickup.preferredDate < today()) fail(409, 'The requested date has passed. Ask an administrator to reschedule.');
      pickup.scheduledDate = pickup.preferredDate;
    }
    changeStatus(pickup, target, req.user);
    // Save the collector’s confirmation or start of collection.
    await pickup.save({ session });
    await updatePickupAlerts(pickup, target === 'Scheduled' ? 'Pickup scheduled' : 'Collector out for pickup', session);
    return pickup;
  });
  send(res, pickup, 'Pickup status updated.');
}

export async function verifyWaste(req, res) {
  const items = jsonArray(req.body.items, 'waste verification details');
  const oldProof = [];
  const pickup = await withUploads(req.files, 'collection-proof', images => mongoose.connection.transaction(async session => {
    oldProof.length = 0;
    const pickup = await findPickup(req, session);
    if (pickup.status !== 'Out for Pickup' || pickup.issue?.reason) fail(409, 'Start the pickup before verifying waste.');
    const selected = items.map(item => id(item.wasteId, 'waste ID'));
    if (selected.length !== pickup.wasteIds.length || new Set(selected).size !== selected.length || selected.some(value => !pickup.wasteIds.map(String).includes(value))) fail(400, 'Verify each item in the pickup once.');
    const proofIndices = items.map(item => item.proofIndex).filter(value => value !== undefined && value !== null);
    if (proofIndices.length !== images.length || new Set(proofIndices).size !== proofIndices.length) fail(400, 'Assign each proof image to one item.');

    for (const item of items) {
      if (typeof item.accepted !== 'boolean') fail(400, 'Choose whether each item was accepted.');
      const fields = {
        verifiedWeight: item.accepted ? number(item.weight, 'collected weight', 0.001) : 0,
        verifiedQuantity: item.accepted ? number(item.quantity, 'collected quantity', 1, true, 10000) : 0,
        verifiedCondition: choice(item.condition, conditions, 'verified condition'),
        collectionAccepted: item.accepted,
        rejectionReason: item.accepted ? '' : text(item.rejectionReason, 'Rejection reason', true, 400),
        verificationRemarks: text(item.remarks, 'Verification remarks')
      };
      if (item.proofIndex !== undefined && item.proofIndex !== null) {
        if (!images.length) fail(400, 'Upload the selected verification proof.');
        fields.collectionProof = [images[number(item.proofIndex, 'proof image index', 0, true, images.length - 1)]];
      }
      // Save verified values only for a waste item assigned to this pickup.
      const previous = await Waste.findOneAndUpdate({ _id: item.wasteId, activePickupId: pickup._id }, fields, { session });
      if (!previous) fail(409, 'A waste registration is no longer assigned to this pickup.');
      if (fields.collectionProof) oldProof.push(...previous.collectionProof);
    }
    pickup.statusHistory.push(history(pickup.status, req.user, 'Waste verification saved.'));
    // Record verification on the pickup to serialize updates with collection and rescheduling.
    await pickup.save({ session });
    return pickup;
  }));
  await removeFiles(oldProof);
  send(res, pickup, 'Waste verification saved.');
}

export async function collectWaste(req, res) {
  const remarks = text(req.body?.remarks, 'Collection remarks');
  const pickup = await withUploads(req.files, 'collection-proof', images => mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (pickup.status !== 'Out for Pickup' || pickup.issue?.reason) fail(409, 'Start the pickup before recording collection.');
    // Check that every assigned waste item was verified and at least one was accepted.
    const items = await Waste.find({ activePickupId: pickup._id }).select('collectionAccepted').session(session);
    if (items.length !== pickup.wasteIds.length || items.some(item => typeof item.collectionAccepted !== 'boolean') || !items.some(item => item.collectionAccepted)) fail(409, 'Verify all items and accept at least one, or report a failed pickup.');
    pickup.collectedAt = new Date();
    pickup.collectionProof = images;
    changeStatus(pickup, 'Collected', req.user, remarks);
    // Store collection and advance accepted and rejected waste to their corresponding states.
    await pickup.save({ session });
    await Waste.updateMany({ activePickupId: pickup._id, collectionAccepted: true }, { status: 'Collected' }, { session });
    await Waste.updateMany({ activePickupId: pickup._id, collectionAccepted: false }, { status: 'Rejected' }, { session });
    await updatePickupAlerts(pickup, 'E-waste collected', session);
    return pickup;
  }));
  send(res, pickup, 'Waste marked as collected.');
}

export async function deliverWaste(req, res) {
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (pickup.status !== 'Collected' || !pickup.recyclingCentreId) fail(409, 'Collect the waste before recording delivery.');
    pickup.deliveredAt = new Date();
    changeStatus(pickup, 'Delivered to Recycler', req.user, text(req.body?.remarks, 'Delivery remarks'));
    // Update the pickup and accepted waste items for the receiving recycling centre.
    await pickup.save({ session });
    await Waste.updateMany({ activePickupId: pickup._id, collectionAccepted: true }, { status: 'Delivered to Recycler' }, { session });
    await updatePickupAlerts(pickup, 'Waste delivered to recycler', session);
    return pickup;
  });
  send(res, pickup, 'Delivery recorded.');
}

export async function reportIssue(req, res) {
  const reason = choice(req.body.reason, issueReasons, 'issue reason');
  const remarks = text(req.body.remarks, 'Remarks', reason === 'Other reason');
  const pickup = await mongoose.connection.transaction(async session => {
    const pickup = await findPickup(req, session);
    if (!['Scheduled', 'Out for Pickup'].includes(pickup.status) || pickup.issue?.reason) fail(409, 'This pickup cannot currently be reported as failed.');
    pickup.issue = { reason, remarks, date: new Date() };
    pickup.statusHistory.push(history(pickup.status, req.user, 'Failed attempt: ' + reason + (remarks ? '. ' + remarks : '')));
    // Keep the failed attempt with its pickup for an administrator to review.
    await pickup.save({ session });
    await notifyAdmins('Failed pickup reported', pickup.trackingId + ': ' + reason, 'pickup', pickup._id, session);
    return pickup;
  });
  send(res, pickup, 'Issue reported.', 201);
}
