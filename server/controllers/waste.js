import mongoose from 'mongoose';
import { Pickup, RecyclingRecord, Waste, WasteCategory, conditions } from '../models/waste.js';
import { choice, dateFilter, fail, id, jsonArray, number, pageOf, search, send, text } from '../utils/http.js';
import { removeFiles, withUploads } from '../middleware/upload.js';

const categoryFields = { path: 'categoryId', select: 'name pointsPerKg image isActive' };
const wasteFields = { path: 'userId', select: 'name email mobile' };

function wasteDetails(body) {
  const categoryId = id(body.categoryId, 'waste category');
  return {
    categoryId, productName: text(body.productName, 'Product name', true, 120),
    brand: text(body.brand, 'Brand', false, 100), model: text(body.model, 'Model', false, 100),
    description: text(body.description, 'Description'), quantity: number(body.quantity, 'quantity', 1, true, 10000),
    estimatedWeight: number(body.estimatedWeight, 'estimated weight', 0.001), condition: choice(body.condition, conditions, 'condition'),
    age: text(body.age, 'Approximate age', false, 80), remarks: text(body.remarks, 'Instructions')
  };
}

async function lockCategory(categoryId, session) {
  // Require an active waste category before accepting an item.
  // Increment its version to prevent simultaneous deletion while adding a reference.
  const result = await WasteCategory.updateOne({ _id: categoryId, isActive: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
  if (!result.matchedCount) fail(400, 'Choose an active waste category.');
}

export async function addWaste(req, res) {
  const details = wasteDetails(req.body);
  const waste = await withUploads(req.files, 'waste', images => mongoose.connection.transaction(async session => {
    await lockCategory(details.categoryId, session);
    // Store the waste registration with the current customer as owner.
    const [registration] = await Waste.create([{ ...details, userId: req.user._id, images }], { session });
    return registration;
  }));
  send(res, waste, 'Waste registered.', 201);
}

export async function listWaste(req, res) {
  const filter = { ...dateFilter(req.query) };
  if (req.user.role !== 'admin') filter.userId = req.user._id;
  else if (req.query.userId) filter.userId = id(req.query.userId);
  if (req.query.categoryId) filter.categoryId = id(req.query.categoryId);
  if (req.query.status) filter.status = text(req.query.status, 'Status');
  if (req.query.available === 'true') Object.assign(filter, { activePickupId: null, status: 'Registered' });
  if (req.query.search) {
    const term = search(req.query.search);
    // Match category names as well as product fields in the waste list.
    const categories = await WasteCategory.find({ name: term }).select('_id');
    filter.$or = [{ productName: term }, { brand: term }, { model: term }, { categoryId: { $in: categories.map(category => category._id) } }];
  }
  send(res, await pageOf(Waste, filter, req.query, req.user.role === 'admin' ? [categoryFields, wasteFields] : [categoryFields]));
}

export async function getWaste(req, res) {
  // Fetch only this customer’s item, or allow administrators to inspect any registration.
  const filter = { _id: id(req.params.id) };
  if (req.user.role !== 'admin') filter.userId = req.user._id;
  const waste = await Waste.findOne(filter).populate(categoryFields).lean();
  if (!waste) fail(404, 'Waste item not found.');
  // Find the recycling record for this item and the active pickup, when present.
  const pickup = waste.activePickupId ? await Pickup.findById(waste.activePickupId).select('trackingId status scheduledDate preferredDate') : null;
  const recycling = pickup ? await RecyclingRecord.findOne({ pickupId: pickup._id, wasteId: waste._id }) : null;
  send(res, { ...waste, pickup, recycling, estimatedReward: Math.round(waste.estimatedWeight * (waste.categoryId?.pointsPerKg || 0)) });
}

export async function updateWaste(req, res) {
  const filter = { _id: id(req.params.id), userId: req.user._id };
  // Verify ownership and current pickup status before processing new pictures.
  const waste = await Waste.findOne(filter);
  if (!waste) fail(404, 'Waste item not found.');
  if (waste.activePickupId || waste.status !== 'Registered') fail(409, 'Only unassigned waste can be edited.');
  const details = wasteDetails(req.body);
  const kept = req.body.keptImages === undefined ? null : jsonArray(req.body.keptImages, 'retained images');
  const imagesToKeep = kept ? waste.images.filter(image => kept.includes(String(image._id))) : waste.images;
  if (imagesToKeep.length + (req.files?.length || 0) > 5) fail(400, 'A waste item can have up to five images.');
  const updated = await withUploads(req.files, 'waste', images => mongoose.connection.transaction(async session => {
    await lockCategory(details.categoryId, session);
    // Update only an unchanged, unlocked registration to avoid overwriting pickup assignments or edits.
    const result = await Waste.findOneAndUpdate({ ...filter, activePickupId: null, status: 'Registered', updatedAt: waste.updatedAt }, { ...details, images: [...imagesToKeep, ...images] }, { returnDocument: 'after', runValidators: true, session });
    if (!result) fail(409, 'The item changed. Refresh and try again.');
    return result;
  }));
  await removeFiles(waste.images.filter(image => !imagesToKeep.includes(image)));
  send(res, updated, 'Waste details updated.');
}

export async function deleteWaste(req, res) {
  const wasteId = id(req.params.id);
  const waste = await mongoose.connection.transaction(async session => {
    // Lock deletion to the customer’s unassigned item and preserve any pickup history.
    const deleted = await Waste.findOneAndDelete({ _id: wasteId, userId: req.user._id, status: 'Registered', activePickupId: null }, { session });
    if (!deleted) fail(404, 'Unassigned waste item not found.');
    if (await Pickup.exists({ wasteIds: wasteId, userId: req.user._id }).session(session)) fail(409, 'This item has pickup history and cannot be deleted.');
    return deleted;
  });
  await removeFiles(waste.images);
  send(res, null, 'Waste item deleted.');
}
