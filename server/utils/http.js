import mongoose from 'mongoose';

export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function send(res, data, message = 'Success.', status = 200) {
  res.status(status).json({ success: true, message, data });
}

export function id(value, label = 'ID') {
  if (!mongoose.isObjectIdOrHexString(value)) fail(400, 'Invalid ' + label + '.');
  return value;
}

export function sameId(first, second) {
  return Boolean(first && second && String(first._id || first) === String(second._id || second));
}

export function text(value, label, required = false, max = 1000) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (required && !result) fail(400, label + ' is required.');
  if (result.length > max) fail(400, label + ' is too long.');
  return result;
}

export function number(value, label, min = 0, integer = false, max = 1_000_000) {
  const result = Number(value);
  if (!['number', 'string'].includes(typeof value) || value === '' || String(value).trim() === '' || !Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) {
    fail(400, 'Enter a valid ' + label + '.');
  }
  return result;
}

export function choice(value, options, label) {
  if (!options.includes(value)) fail(400, 'Select a valid ' + label + '.');
  return value;
}

export function email(value) {
  const result = text(value, 'Email', true, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail(400, 'Enter a valid email address.');
  return result;
}

export function mobile(value) {
  const result = text(value, 'Mobile number', true, 20);
  if (!/^\+?[1-9]\d{9,14}$/.test(result)) fail(400, 'Enter a valid mobile number.');
  return result;
}

export function address(body) {
  const result = {};
  for (const key of ['address', 'state', 'district', 'city', 'pinCode']) {
    result[key] = text(body?.[key], key === 'pinCode' ? 'PIN code' : key, true, key === 'address' ? 300 : 80);
  }
  if (!/^\d{6}$/.test(result.pinCode)) fail(400, 'PIN code must have six digits.');
  result.landmark = text(body?.landmark, 'Landmark');
  return result;
}

export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format();
}

export function date(value, allowPast = false) {
  const parsed = new Date(value);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || (!allowPast && value < today())) {
    fail(400, 'Choose a valid date' + (allowPast ? '.' : ' today or later.'));
  }
  return value;
}

export function search(value) {
  const query = text(value, 'Search', false, 100);
  return new RegExp([...query].map(character => '\\^$.|?*+()[]{}'.includes(character) ? '\\' + character : character).join(''), 'i');
}

export function dateFilter(query) {
  if (!query.from && !query.to) return {};
  const createdAt = {};
  if (query.from) createdAt.$gte = new Date(date(query.from, true) + 'T00:00:00+05:30');
  if (query.to) createdAt.$lte = new Date(date(query.to, true) + 'T23:59:59.999+05:30');
  if (createdAt.$gte > createdAt.$lte) fail(400, 'The end date must follow the start date.');
  return { createdAt };
}

export async function pageOf(model, filter, query, populate = [], select = '') {
  const page = number(query.page ?? 1, 'page', 1, true);
  const limit = number(query.limit ?? 10, 'page size', 1, true, 100);
  // Get one page and count matching records in the same collection.
  const [items, total] = await Promise.all([
    model.find(filter).select(select).populate(populate).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    model.countDocuments(filter)
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function jsonArray(value, label) {
  try {
    const values = typeof value === 'string' ? JSON.parse(value) : value;
    if (Array.isArray(values)) return values;
  } catch {
    fail(400, 'Invalid ' + label + '.');
  }
  fail(400, 'Provide ' + label + '.');
}
