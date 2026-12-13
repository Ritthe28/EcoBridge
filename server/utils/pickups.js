import { randomBytes } from 'node:crypto';
import { Pickup, RecyclingCentre } from '../models/waste.js';
import { fail, id } from './http.js';
import { notify } from './notifications.js';

export const pickupDetails = [
  { path: 'userId', select: 'name email mobile' },
  { path: 'collectorId', select: 'name mobile' },
  { path: 'recyclingCentreId', select: 'name address mobile email' },
  { path: 'wasteIds', populate: { path: 'categoryId', select: 'name pointsPerKg' } },
  { path: 'statusHistory.updatedUser', select: 'name role' }
];

export const pickupSummary = pickupDetails.slice(0, 4);
export const pickupCode = () => 'ECO-' + randomBytes(8).toString('hex').toUpperCase();

export async function recyclerCentre(user, session) {
  // Find the recycling centre owned by this recycler to scope all receipt and recycling operations.
  const centre = await RecyclingCentre.findOne({ ownerId: user._id }).session(session || null);
  if (!centre) fail(403, 'Submit a recycling centre before managing deliveries.');
  return centre;
}

export async function pickupScope(user, session) {
  if (user.role === 'admin') return {};
  if (user.role === 'customer') return { userId: user._id };
  if (user.approvalStatus !== 'approved') fail(403, 'Your account needs administrator approval.');
  if (user.role === 'collector') return { collectorId: user._id };
  const centre = await recyclerCentre(user, session);
  return { recyclingCentreId: centre._id };
}

export async function findPickup(req, session, byTracking = false) {
  const filter = byTracking ? { trackingId: String(req.params.trackingId).trim().toUpperCase() } : { _id: id(req.params.id, 'pickup ID') };
  const scope = await pickupScope(req.user, session);
  // Find the pickup within the authenticated customer, collector, or recycler’s scope.
  const pickup = await Pickup.findOne({ ...filter, ...scope }).session(session || null);
  if (!pickup) fail(404, 'Pickup not found.');
  return pickup;
}

export function history(status, user, remarks = '') {
  return { status, date: new Date(), updatedUser: user._id, remarks };
}

export function changeStatus(pickup, status, user, remarks) {
  pickup.status = status;
  pickup.statusHistory.push(history(status, user, remarks));
}

export async function updatePickupAlerts(pickup, title, session, recipientIds = []) {
  let ownerId;
  if (pickup.recyclingCentreId) {
    // Resolve the centre owner to notify the assigned recycler.
    const centre = await RecyclingCentre.findById(pickup.recyclingCentreId).select('ownerId').session(session);
    ownerId = centre?.ownerId;
  }
  await notify([pickup.userId, pickup.collectorId, ownerId, ...recipientIds], title, pickup.trackingId + ' · ' + pickup.status, 'pickup', pickup._id, session);
}
