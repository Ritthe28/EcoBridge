import mongoose from 'mongoose';

const { Schema, model } = mongoose;

export const ref = (name, options = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...options });
export const amount = (options = {}) => ({ type: Number, min: 0, default: 0, ...options });
export const addressFields = { address: String, state: String, district: String, city: String, pinCode: String, landmark: String };
export const imageFields = { url: String, publicId: String, format: String, deliveryType: String };
export const conditions = ['Working', 'Partially working', 'Damaged', 'Completely non-working'];
export const pickupStatuses = ['Pending', 'Approved', 'Assigned', 'Scheduled', 'Out for Pickup', 'Collected', 'Delivered to Recycler', 'Recycling in Progress', 'Recycled', 'Completed', 'Cancelled', 'Rejected'];
export const timeSlots = ['9:00 AM – 12:00 PM', '12:00 PM – 3:00 PM', '3:00 PM – 6:00 PM'];
export const approvals = ['pending', 'approved', 'rejected'];
export const issueReasons = ['Customer unavailable', 'Incorrect address', 'Waste not available', 'Unsafe or unacceptable waste', 'Other reason'];

export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  mobile: { type: String, required: true },
  role: { type: String, enum: ['customer', 'collector', 'recycler', 'admin'], required: true, index: true },
  profileImage: imageFields,
  address: addressFields,
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  approvalStatus: { type: String, enum: approvals, default: 'pending' },
  recyclingCentreId: ref('RecyclingCentre'),
  passwordChangedAt: Date
}, { timestamps: true }));

export const WasteCategory = model('WasteCategory', new Schema({
  name: { type: String, required: true, trim: true, unique: true },
  description: String,
  image: imageFields,
  pointsPerKg: amount(),
  acceptedItems: [String],
  isActive: { type: Boolean, default: true }
}, { timestamps: true }));

export const Waste = model('Waste', new Schema({
  userId: ref('User', { required: true, index: true }),
  categoryId: ref('WasteCategory', { required: true, index: true }),
  productName: { type: String, required: true, trim: true },
  brand: String,
  model: String,
  description: String,
  quantity: amount({ min: 1, required: true }),
  estimatedWeight: amount({ min: 0.001, required: true }),
  condition: { type: String, enum: conditions, required: true },
  age: String,
  images: [imageFields],
  remarks: String,
  status: { type: String, default: 'Registered', index: true },
  activePickupId: ref('Pickup', { default: null, index: true }),
  verifiedWeight: Number,
  verifiedQuantity: Number,
  verifiedCondition: { type: String, enum: conditions },
  collectionAccepted: Boolean,
  rejectionReason: String,
  verificationRemarks: String,
  collectionProof: [imageFields],
  recycledWeight: Number,
  finalReward: Number
}, { timestamps: true }));

export const Pickup = model('Pickup', new Schema({
  trackingId: { type: String, required: true, unique: true },
  userId: ref('User', { required: true, index: true }),
  collectorId: ref('User', { index: true }),
  recyclingCentreId: ref('RecyclingCentre', { index: true }),
  wasteIds: [ref('Waste')],
  pickupAddress: addressFields,
  customerName: String,
  contactNumber: String,
  preferredDate: String,
  preferredTime: { type: String, enum: timeSlots },
  scheduledDate: String,
  status: { type: String, enum: pickupStatuses, default: 'Pending', index: true },
  statusHistory: [{ status: String, date: Date, updatedUser: ref('User'), remarks: String }],
  collectionProof: [imageFields],
  collectedAt: Date,
  deliveredAt: Date,
  receivedAt: Date,
  completedAt: Date,
  remarks: String,
  cancellationReason: String,
  issue: { reason: String, remarks: String, date: Date },
  totalReward: amount()
}, { timestamps: true }));

export const RecyclingCentre = model('RecyclingCentre', new Schema({
  name: { type: String, required: true, trim: true },
  ownerId: ref('User', { required: true, unique: true }),
  organizationName: String,
  contactPerson: String,
  email: String,
  mobile: String,
  address: addressFields,
  acceptedCategories: [ref('WasteCategory')],
  processingCapacity: amount(),
  operatingHours: String,
  certificationNumber: String,
  verificationDocuments: { type: [new Schema(imageFields)], select: false },
  approvalStatus: { type: String, enum: approvals, default: 'pending' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true }));

const recordSchema = new Schema({
  pickupId: ref('Pickup', { required: true }),
  wasteId: ref('Waste', { required: true }),
  recyclerId: ref('User', { required: true }),
  recyclingCentreId: ref('RecyclingCentre', { required: true, index: true }),
  receivedWeight: amount(),
  recycledWeight: amount(),
  rejectedWeight: amount(),
  recycledQuantity: amount(),
  recyclingMethod: String,
  recoveredMaterials: String,
  receiptProof: [imageFields],
  proofImages: [imageFields],
  discrepancy: String,
  status: { type: String, enum: ['Received', 'In Progress', 'Completed'], default: 'Received' },
  progress: String,
  recyclingDate: Date,
  rewardCredited: { type: Boolean, default: false },
  rewardPoints: amount(),
  remarks: String
}, { timestamps: true });

recordSchema.index({ pickupId: 1, wasteId: 1 }, { unique: true });
export const RecyclingRecord = model('RecyclingRecord', recordSchema);
