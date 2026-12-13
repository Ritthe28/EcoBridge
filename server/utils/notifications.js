import { Notification } from '../models/community.js';
import { User } from '../models/waste.js';

export async function notify(userIds, title, message, type, referenceId, session) {
  const users = [...new Set(userIds.filter(Boolean).map(String))];
  if (users.length === 0) return;
  // Store one notification per recipient so read state stays private.
  await Notification.insertMany(users.map(userId => ({ userId, title, message, type, referenceId })), { session });
}

export async function notifyAdmins(title, message, type, referenceId, session) {
  // Find administrators eligible to act on the notification.
  const administrators = await User.find({ role: 'admin', status: 'active' }).select('_id').session(session || null).lean();
  await notify(administrators.map(user => user._id), title, message, type, referenceId, session);
}
