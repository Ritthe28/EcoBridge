import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { Certificate, Feedback, Notification, PlatformSettings, SupportTicket, issueCategories, ticketStatuses } from '../models/community.js';
import { Pickup } from '../models/waste.js';
import { choice, dateFilter, email, fail, id, number, pageOf, search, send, text } from '../utils/http.js';
import { signedDocument, withUploads } from '../middleware/upload.js';
import { notify, notifyAdmins } from '../utils/notifications.js';

export async function listNotifications(req, res) {
  const filter = { userId: req.user._id };
  // Include the unread count alongside the page of this user’s notifications.
  const [page, unread] = await Promise.all([pageOf(Notification, filter, req.query), Notification.countDocuments({ ...filter, isRead: false })]);
  send(res, { ...page, unread });
}

export async function readNotification(req, res) {
  // Mark a notification read only for its recipient.
  const notification = await Notification.findOneAndUpdate({ _id: id(req.params.id), userId: req.user._id }, { isRead: true }, { returnDocument: 'after' });
  if (!notification) fail(404, 'Notification not found.');
  send(res, notification, 'Notification read.');
}

export async function readAllNotifications(req, res) {
  // Mark this user's unread notifications read together.
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
  send(res, null, 'All notifications read.');
}

export async function deleteNotification(req, res) {
  // Delete a notification only when addressed to the current user.
  const notification = await Notification.findOneAndDelete({ _id: id(req.params.id), userId: req.user._id });
  if (!notification) fail(404, 'Notification not found.');
  send(res, null, 'Notification deleted.');
}

export async function createTicket(req, res) {
  const body = req.body;
  const isContact = req.route.path === '/public/contact';
  const fields = {
    userId: req.user?._id, contactName: req.user?.name, contactEmail: req.user?.email,
    subject: text(body.subject, 'Subject', true, 140),
    description: text(body.description, 'Description', true, 3000),
    category: isContact ? 'Other issue' : choice(body.category, issueCategories, 'issue category')
  };
  if (!req.user) {
    fields.contactName = text(body.name, 'Contact name', true, 100);
    fields.contactEmail = email(body.email);
  }
  if (!isContact && body.pickupId) {
    // Only allow attachment of a pickup belonging to the customer who opened the ticket.
    if (!(await Pickup.exists({ _id: id(body.pickupId), userId: req.user._id }))) fail(404, 'Pickup not found.');
    fields.pickupId = body.pickupId;
  }
  const ticket = await withUploads(req.files, 'support', attachments => mongoose.connection.transaction(async session => {
    // Store the support message and notify the administrators in the same write.
    const [created] = await SupportTicket.create([{ ...fields, attachments }], { session });
    await notifyAdmins('New support ticket', created.subject, 'support', created._id, session);
    return created;
  }), true);
  send(res, ticket, 'Message sent.', 201);
}

function ticketScope(req) {
  return req.user.role === 'admin' ? {} : { userId: req.user._id };
}

export async function listTickets(req, res) {
  const filter = { ...ticketScope(req), ...dateFilter(req.query) };
  if (req.query.status) filter.status = choice(req.query.status, ticketStatuses, 'ticket status');
  if (req.query.search) filter.subject = search(req.query.search);
  send(res, await pageOf(SupportTicket, filter, req.query));
}

async function findTicket(req, session) {
  // Find a ticket only when the signed-in user opened it or is an administrator.
  const ticket = await SupportTicket.findOne({ ...ticketScope(req), _id: id(req.params.id) }).session(session || null);
  if (!ticket) fail(404, 'Support ticket not found.');
  return ticket;
}

export async function getTicket(req, res) {
  const ticket = await findTicket(req);
  // Fetch the author name for every stored reply.
  await ticket.populate('replies.userId', 'name role');
  send(res, ticket);
}

export async function getAttachment(req, res) {
  const ticket = await findTicket(req);
  const attachment = ticket.attachments.id(id(req.params.attachmentId));
  if (!attachment) fail(404, 'Attachment not found.');
  send(res, { url: signedDocument(attachment) });
}

export async function replyToTicket(req, res) {
  const message = text(req.body.message, 'Reply', true, 3000);
  const ticket = await mongoose.connection.transaction(async session => {
    const ticket = await findTicket(req, session);
    if (ticket.status === 'Closed') fail(409, 'This ticket is closed.');
    ticket.replies.push({ userId: req.user._id, message, date: new Date() });
    if (ticket.status === 'Open') ticket.status = 'In Progress';
    // Append the reply to the ticket and notify the other party.
    await ticket.save({ session });
    if (req.user.role === 'admin') await notify([ticket.userId], 'Support replied', ticket.subject, 'support', ticket._id, session);
    else await notifyAdmins('New support reply', ticket.subject, 'support', ticket._id, session);
    return ticket;
  });
  send(res, ticket, 'Reply sent.', 201);
}

export async function updateTicketStatus(req, res) {
  const status = choice(req.body.status, ticketStatuses, 'ticket status');
  // Update the status of the support ticket selected by the administrator.
  const ticket = await SupportTicket.findByIdAndUpdate(id(req.params.id), { status }, { returnDocument: 'after' });
  if (!ticket) fail(404, 'Support ticket not found.');
  send(res, ticket, 'Ticket status updated.');
}

export async function submitFeedback(req, res) {
  const body = req.body;
  const pickupId = id(body.pickupId);
  // Only accept feedback from the owner of a completed pickup.
  if (!(await Pickup.exists({ _id: pickupId, userId: req.user._id, status: 'Completed' }))) fail(404, 'Completed pickup not found.');
  // Save the feedback once using the unique pickup index.
  const feedback = await Feedback.create({
    userId: req.user._id, pickupId,
    rating: number(body.rating, 'rating', 1, true, 5),
    collectionExperience: text(body.collectionExperience, 'Collection experience'),
    recyclingExperience: text(body.recyclingExperience, 'Recycling experience'),
    comment: text(body.comment, 'Comments')
  });
  send(res, feedback, 'Feedback submitted.', 201);
}

export async function listFeedback(req, res) {
  const filter = req.user.role === 'admin' ? {} : { userId: req.user._id };
  if (req.query.pickupId) filter.pickupId = id(req.query.pickupId);
  send(res, await pageOf(Feedback, filter, req.query, [{ path: 'pickupId', select: 'trackingId' }, { path: 'userId', select: 'name' }]));
}

export async function listCertificates(req, res) {
  send(res, await pageOf(Certificate, { userId: req.user._id }, req.query));
}

export async function getCertificate(req, res) {
  // Retrieve the certificate and personal details only for the owner.
  const certificate = await Certificate.findOne({ _id: id(req.params.id), userId: req.user._id }).lean();
  if (!certificate) fail(404, 'Acknowledgement not found.');
  const url = new URL('/verify/' + certificate.certificateId, process.env.CLIENT_URL || 'http://localhost:5173');
  const qrCode = await QRCode.toDataURL(url.href, { width: 180, margin: 2 });
  send(res, { ...certificate, qrCode, verificationUrl: url.href });
}

export async function verifyCertificate(req, res) {
  // Return only the non-sensitive fields of the public certificate snapshot.
  const certificate = await Certificate.findOne({ certificateId: req.params.certificateId.toUpperCase() }).select('certificateId centreName categories recycledWeight issuedAt -_id');
  if (!certificate) fail(404, 'Acknowledgement not found.');
  send(res, certificate);
}

export async function getSettings(req, res) {
  // Load the current administrator settings, with defaults before the first edit.
  const settings = await PlatformSettings.findOne({ key: 'platform' });
  send(res, settings || { badgeWeights: [5, 25, 50, 100], contactEmail: '' });
}

export async function publicSettings(req, res) {
  // Select only the public support contact from the platform settings record.
  const settings = await PlatformSettings.findOne({ key: 'platform' }).select('contactEmail -_id');
  send(res, { contactEmail: settings?.contactEmail || '' });
}

export async function saveSettings(req, res) {
  if (!Array.isArray(req.body.badgeWeights) || req.body.badgeWeights.length !== 4) fail(400, 'Enter all four badge thresholds.');
  const badgeWeights = req.body.badgeWeights.map(value => number(value, 'badge threshold', 0.001));
  if (badgeWeights.some((weight, index) => index > 0 && weight <= badgeWeights[index - 1])) fail(400, 'Badge thresholds must be in ascending order.');
  const contactEmail = req.body.contactEmail ? email(req.body.contactEmail) : '';
  // Update the existing platform configuration or create it on the first save.
  const settings = await PlatformSettings.findOneAndUpdate({ key: 'platform' }, { badgeWeights, contactEmail }, { upsert: true, returnDocument: 'after' });
  send(res, settings, 'Platform settings saved.');
}
