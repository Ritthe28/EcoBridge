import mongoose from 'mongoose';
import { RecyclingCentre, User, Waste, WasteCategory, approvals } from '../models/waste.js';
import { address, choice, email, fail, id, jsonArray, mobile, number, pageOf, sameId, search, send, text } from '../utils/http.js';
import { removeFiles, signedDocument, withUploads } from '../middleware/upload.js';
import { notify, notifyAdmins } from '../utils/notifications.js';

const publicCentreFields = 'name address mobile email acceptedCategories operatingHours approvalStatus';
const categoryFields = { path: 'acceptedCategories', match: { isActive: true }, select: 'name acceptedItems' };

export async function getCategories(req, res) {
  // Find active waste categories in creation order for the public catalogue and registration form.
  const categories = await WasteCategory.find({ isActive: true }).sort({ createdAt: 1, _id: 1 });
  send(res, categories);
}

export async function getCategory(req, res) {
  // Find the requested public waste category by ID.
  const category = await WasteCategory.findOne({ _id: id(req.params.id), isActive: true });
  if (!category) fail(404, 'Category not found.');
  send(res, category);
}

export async function listAdminCategories(req, res) {
  send(res, await pageOf(WasteCategory, req.query.search ? { name: search(req.query.search) } : {}, req.query));
}

export async function saveCategory(req, res) {
  const body = req.body;
  const fields = {
    name: text(body.name, 'Name', true, 100),
    description: text(body.description, 'Description', true),
    acceptedItems: (Array.isArray(body.acceptedItems) ? body.acceptedItems : String(body.acceptedItems || '').split(',')).map(value => text(value, 'Accepted item')).filter(Boolean),
    pointsPerKg: number(body.pointsPerKg, 'points per kilogram'),
    isActive: body.isActive !== false && body.isActive !== 'false'
  };
  if (!fields.acceptedItems.length) fail(400, 'Enter at least one accepted item.');

  let oldImage;
  const category = await withUploads(req.files, 'categories', async images => {
    if (images.length) fields.image = images[0];
    // Create a category, or replace its editable details and retrieve the prior image for cleanup.
    if (!req.params.id) return WasteCategory.create(fields);
    const previous = await WasteCategory.findByIdAndUpdate(id(req.params.id), fields, { runValidators: true });
    if (!previous) fail(404, 'Category not found.');
    oldImage = previous.image;
    return { ...previous.toObject(), ...fields };
  });

  if (req.files?.length) await removeFiles([oldImage]);
  send(res, category, 'Category saved.', req.params.id ? 200 : 201);
}

export async function removeCategory(req, res) {
  const categoryId = id(req.params.id);
  const category = await mongoose.connection.transaction(async session => {
    // Lock the category for deletion and check for waste and intake references before committing.
    const deleted = await WasteCategory.findByIdAndDelete(categoryId, { session });
    if (!deleted) fail(404, 'Category not found.');
    if (await Waste.exists({ categoryId }).session(session) || await RecyclingCentre.exists({ acceptedCategories: categoryId }).session(session)) fail(409, 'This category is in use. Deactivate it instead.');
    return deleted;
  });
  await removeFiles([category.image]);
  send(res, null, 'Category deleted.');
}

export async function getCentres(req, res) {
  // Only expose the contact and intake details of approved, active centres.
  const centres = await RecyclingCentre.find({ approvalStatus: 'approved', isActive: true }).select(publicCentreFields).populate(categoryFields).sort('name');
  send(res, centres);
}

export async function getCentre(req, res) {
  // Find a centre in the public directory using its ID.
  const centre = await RecyclingCentre.findOne({ _id: id(req.params.id), approvalStatus: 'approved', isActive: true }).select(publicCentreFields).populate(categoryFields);
  if (!centre) fail(404, 'Recycling centre not found.');
  send(res, centre);
}

export async function getOwnCentre(req, res) {
  // Find the centre owned by the signed-in recycler, including a list of uploaded documents.
  const centre = await RecyclingCentre.findOne({ ownerId: req.user._id }).select('+verificationDocuments').populate('acceptedCategories', 'name');
  send(res, centre, 'Centre fetched.');
}

export async function saveCentre(req, res) {
  const body = req.body;
  const acceptedCategories = jsonArray(body.acceptedCategories, 'accepted categories').map(value => id(value, 'category ID'));
  if (!acceptedCategories.length || new Set(acceptedCategories).size !== acceptedCategories.length) fail(400, 'Choose one or more distinct accepted categories.');
  const editable = {
    name: text(body.name, 'Centre name', true, 120),
    organizationName: text(body.organizationName, 'Organization name', true, 120),
    contactPerson: text(body.contactPerson, 'Contact person', true, 100),
    email: email(body.email), mobile: mobile(body.mobile),
    address: address(typeof body.address === 'string' ? parseAddress(body.address) : body.address),
    acceptedCategories,
    processingCapacity: number(body.processingCapacity, 'daily processing capacity', 0.001),
    operatingHours: text(body.operatingHours, 'Operating hours', true, 200),
    certificationNumber: text(body.certificationNumber, 'Registration number', true, 100)
  };
  let oldDocuments = [];
  const centre = await withUploads(req.files, 'centre-documents', documents => mongoose.connection.transaction(async session => {
    oldDocuments = [];
    // Lock the referenced categories so a category cannot be removed while adding a new intake rule.
    const categories = await WasteCategory.updateMany({ _id: { $in: acceptedCategories } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (categories.matchedCount !== acceptedCategories.length) fail(400, 'An accepted category was not found.');
    let existing;
    if (req.params.id) {
      // Load centre ownership and documents before allowing an edit.
      existing = await RecyclingCentre.findById(id(req.params.id)).select('+verificationDocuments').session(session);
      if (!existing || (req.user.role !== 'admin' && !sameId(existing.ownerId, req.user._id))) fail(404, 'Recycling centre not found.');
    }
    if (!existing) {
      if (!documents.length) fail(400, 'Upload at least one centre verification document.');
      // Create a pending centre linked to its recycler owner.
      [existing] = await RecyclingCentre.create([{ ...editable, ownerId: req.user._id, verificationDocuments: documents }], { session });
    } else {
      Object.assign(existing, editable);
      if (documents.length) {
        oldDocuments = existing.verificationDocuments;
        existing.verificationDocuments = documents;
      }
      if (req.user.role === 'recycler' || documents.length) existing.approvalStatus = 'pending';
      // Save the centre for further review whenever a recycler edits the submission.
      await existing.save({ session });
    }
    if (req.user.role === 'recycler') {
      // Update the recycler's centre reference and notify reviewers in the same transaction.
      await User.updateOne({ _id: req.user._id }, { recyclingCentreId: existing._id }, { session });
      await notifyAdmins('Centre awaiting review', existing.name + ' was submitted for review.', 'centre', existing._id, session);
    }
    return existing;
  }), true);
  await removeFiles(oldDocuments);
  send(res, centre, 'Recycling centre saved.', req.params.id ? 200 : 201);
}

function parseAddress(value) {
  try { return JSON.parse(value); }
  catch { fail(400, 'Enter a valid address.'); }
}

export async function listAdminCentres(req, res) {
  const filter = {};
  if (req.query.search) {
    const term = search(req.query.search);
    filter.$or = [{ name: term }, { 'address.city': term }, { 'address.state': term }, { 'address.district': term }];
  }
  if (req.query.status) filter.approvalStatus = choice(req.query.status, approvals, 'approval status');
  send(res, await pageOf(RecyclingCentre, filter, req.query, [{ path: 'ownerId', select: 'name email' }, { path: 'acceptedCategories', select: 'name' }], '+verificationDocuments'));
}

export async function reviewCentre(req, res) {
  const fields = {};
  if (req.body.approvalStatus) fields.approvalStatus = choice(req.body.approvalStatus, approvals, 'approval status');
  if (typeof req.body.isActive === 'boolean') fields.isActive = req.body.isActive;
  if (!Object.keys(fields).length) fail(400, 'Choose an approval or activation status.');
  // Apply the administrator’s decision to the selected recycling centre.
  const centre = await RecyclingCentre.findByIdAndUpdate(id(req.params.id), fields, { returnDocument: 'after' });
  if (!centre) fail(404, 'Recycling centre not found.');
  await notify([centre.ownerId], 'Recycling centre updated', centre.name + ' · ' + centre.approvalStatus + (centre.isActive ? ' · active' : ' · inactive'), 'centre', centre._id);
  send(res, centre, 'Centre status updated.');
}

export async function getCentreDocument(req, res) {
  // Fetch the requested private document only after the caller’s role is checked by the route.
  const centre = await RecyclingCentre.findById(id(req.params.id)).select('+verificationDocuments');
  if (!centre || (req.user.role !== 'admin' && !sameId(centre.ownerId, req.user._id))) fail(404, 'Recycling centre not found.');
  const document = centre.verificationDocuments.id(id(req.params.documentId));
  if (!document) fail(404, 'Verification document not found.');
  send(res, { url: signedDocument(document) });
}
