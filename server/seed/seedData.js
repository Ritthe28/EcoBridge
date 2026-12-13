import 'dotenv/config';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { categoryList } from '../../shared/catalogue.js';
import { connectDB } from '../config/db.js';
import { Pickup, RecyclingCentre, RecyclingRecord, User, Waste, WasteCategory, timeSlots } from '../models/waste.js';
import { Redemption, Reward, Transaction, Wallet } from '../models/rewards.js';
import { Certificate, Notification, SupportTicket } from '../models/community.js';
import { addRewardPoints } from '../utils/rewards.js';
import { history, pickupCode } from '../utils/pickups.js';

const password = 'EcoBridgeDemo!24';
const demoUsers = [
  ['Meera Kulkarni', 'admin', 'admin'],
  ['Aarav Patil', 'aarav', 'customer'], ['Isha Deshmukh', 'isha', 'customer'],
  ['Kabir Joshi', 'kabir', 'customer'], ['Ananya Shinde', 'ananya', 'customer'], ['Vivaan Pawar', 'vivaan', 'customer'],
  ['Rohan Jadhav', 'rohan', 'collector'], ['Neha Salunkhe', 'neha', 'collector'], ['Dev More', 'dev', 'collector'],
  ['Mehul Shah', 'mehul', 'recycler'], ['Priya Gokhale', 'priya', 'recycler']
];
const cities = [
  ['Pune', '411001'], ['Nashik', '422001'], ['Mumbai', '400001'],
  ['Chhatrapati Sambhajinagar', '431001'], ['Nagpur', '440001'], ['Kolhapur', '416001']
];
const demoRewards = [
  ['Recycled Notebook Voucher', 120], ['Plant Donation Reward', 160], ['Eco Bag Voucher', 210], ['Repair Service Discount', 260],
  ['Refill Kit Voucher', 290], ['Solar Workshop Pass', 330], ['Recycling Partner Discount', 375], ['Sustainability Badge Reward', 90]
];
const daysFromToday = [-20, -19, -18, -17, -16, 2, 3, 4, 5, 0, -1, -2, -3, -4, -5];

const addressFor = index => {
  const [city, pinCode] = cities[index % cities.length];
  return { address: (index + 22) + ' Station Road', state: 'Maharashtra', district: city, city, pinCode };
};

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Use a development database for demo accounts.');
  if (!(await connectDB())) throw new Error('Set MONGODB_URI before running the seed.');
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()));
  // Seed an empty development database so an existing project is never reset or mixed with demo data.
  for (const model of Object.values(mongoose.models)) {
    if (await model.exists({})) throw new Error('The database already contains EcoBridge data. Use a new, empty development database.');
  }
  const hash = await bcrypt.hash(password, 12);

  await mongoose.connection.transaction(async session => {
    // Add fictional accounts for every role and a wallet for each demo customer.
    const users = await User.insertMany(demoUsers.map(([name, email, role], index) => ({
      name, email: email + '@ecobridge.example', password: hash, role, approvalStatus: 'approved',
      mobile: '90000000' + String(index).padStart(2, '0'), address: addressFor(index)
    })), { session });
    const admin = users[0];
    const customers = users.slice(1, 6);
    const collectors = users.slice(6, 9);
    const recyclers = users.slice(9);
    await Wallet.insertMany(customers.map(user => ({ userId: user._id })), { session });

    // Add all waste categories, centre intake rules, and demonstration rewards.
    const categories = await WasteCategory.insertMany(categoryList.map(({ key, ...category }) => category), { session });
    const centres = await RecyclingCentre.insertMany(recyclers.map((user, index) => ({
      name: index === 0 ? 'Pune Circular Electronics Centre' : 'Nashik Electronics Recovery Centre',
      ownerId: user._id, organizationName: 'Demo Eco Recycling Partners', contactPerson: user.name,
      email: user.email, mobile: user.mobile, address: addressFor(index),
      acceptedCategories: categories.map(category => category._id), certificationNumber: 'DEMO-' + (index + 1),
      processingCapacity: 450 + 50 * index, operatingHours: 'Mon–Sat, 9 AM–6 PM', approvalStatus: 'approved'
    })), { session });
    for (const [index, user] of recyclers.entries()) {
      // Link each recycler profile to its seed centre.
      await User.updateOne({ _id: user._id }, { recyclingCentreId: centres[index]._id }, { session });
    }
    const rewards = await Reward.insertMany(demoRewards.map(([name, requiredPoints], index) => ({
      name, requiredPoints, availableQuantity: 12 + index, expiryDate: new Date(Date.now() + 365 * 86400000),
      description: 'A fictional EcoBridge reward for exploring points redemption.',
      terms: 'Demonstration reward. Voucher codes are valid within the EcoBridge demo only.',
      image: { url: categoryList[(index + 1) % categoryList.length].image.url }
    })), { session });

    for (let index = 0; index < 20; index++) {
      const user = customers[index % customers.length];
      const category = categories[(index + 1) % categories.length];
      const weight = index === 0 ? 5 : 1 + index / 4;
      const quantity = 1 + (index % 4);
      const date = new Date(Date.now() + (daysFromToday[index] ?? -1) * 86400000);
      const scheduledDate = date.toISOString().slice(0, 10);
      const status = index < 5 ? 'Completed' : ['Pending', 'Approved', 'Assigned', 'Scheduled', 'Out for Pickup', 'Collected', 'Delivered to Recycler', 'Recycling in Progress', 'Cancelled', 'Rejected'][index - 5];
      const collector = collectors[index % collectors.length];
      const centre = centres[index % centres.length];
      const recycler = recyclers[index % recyclers.length];
      const assigned = status && !['Pending', 'Approved', 'Cancelled', 'Rejected'].includes(status);
      const collected = ['Collected', 'Delivered to Recycler', 'Recycling in Progress', 'Completed'].includes(status);
      const delivered = ['Delivered to Recycler', 'Recycling in Progress', 'Completed'].includes(status);
      const recycled = status === 'Completed';

      // Register one demo item and preserve its verified weights for collected pickups.
      const [waste] = await Waste.create([{
        userId: user._id, categoryId: category._id, productName: category.acceptedItems[0] + ' for recycling',
        brand: 'Demo device', quantity, estimatedWeight: weight, condition: 'Damaged', description: 'Fictional demonstration item.',
        images: [category.image], createdAt: new Date(Math.min(Date.now() - 86400000, date.getTime() - 2 * 86400000)),
        ...(collected ? { verifiedWeight: weight, verifiedQuantity: quantity, verifiedCondition: 'Damaged', collectionAccepted: true } : {})
      }], { session });
      if (!status) continue;
      const stages = [
        ['Pending', user], ['Approved', admin], ['Assigned', admin], ['Scheduled', collector], ['Out for Pickup', collector],
        ['Collected', collector], ['Delivered to Recycler', collector], ['Recycling in Progress', recycler], ['Recycled', recycler], ['Completed', recycler]
      ];
      const byStage = status === 'Cancelled' ? [['Pending', user], ['Cancelled', user]] : status === 'Rejected' ? [['Pending', user], ['Rejected', admin]] : stages.slice(0, stages.findIndex(([stage]) => stage === status) + 1);
      const createdAt = new Date(Math.min(Date.now() - 20 * 60000, date.getTime() - 86400000));
      const stageDate = offset => new Date(offset < 4 || ['Cancelled', 'Rejected'].includes(status) ? createdAt.getTime() + offset * 60000 : date.getTime() - (10 - offset) * 60000);
      // Create a pickup and deterministic history for the corresponding operational stage.
      const [pickup] = await Pickup.create([{
        trackingId: pickupCode(), userId: user._id,
        ...(assigned ? { collectorId: collector._id, recyclingCentreId: centre._id } : {}),
        wasteIds: [waste._id], customerName: user.name, contactNumber: user.mobile, pickupAddress: user.address,
        preferredDate: scheduledDate, preferredTime: timeSlots[index % timeSlots.length], status, createdAt,
        ...(assigned && status !== 'Assigned' ? { scheduledDate } : {}),
        ...(collected ? { collectedAt: stageDate(5) } : {}),
        ...(delivered ? { deliveredAt: stageDate(6) } : {}),
        ...(['Recycling in Progress', 'Completed'].includes(status) ? { receivedAt: new Date(stageDate(6).getTime() + 30000) } : {}),
        ...(recycled ? { completedAt: stageDate(9) } : {}),
        ...(['Cancelled', 'Rejected'].includes(status) ? { cancellationReason: 'Demo request closed before collection.' } : {}),
        statusHistory: byStage.map(([stage, actor], offset) => ({ ...history(stage, actor), date: stageDate(offset) }))
      }], { session });

      if (!['Cancelled', 'Rejected'].includes(status)) {
        waste.activePickupId = pickup._id;
        waste.status = recycled ? 'Recycled' : collected ? status : 'Pickup requested';
      }
      if (['Recycling in Progress', 'Completed'].includes(status)) {
        // Add the matching recycling record for received demo waste.
        const [record] = await RecyclingRecord.create([{
          pickupId: pickup._id, wasteId: waste._id, recyclerId: recycler._id, recyclingCentreId: centre._id,
          receivedWeight: weight, recycledWeight: recycled ? weight : 0, recyclingDate: recycled ? pickup.completedAt : null,
          recycledQuantity: recycled ? quantity : 0,
          recyclingMethod: recycled ? 'Manual disassembly and material separation' : '',
          recoveredMaterials: recycled ? 'Metals and recyclable plastics' : '', status: recycled ? 'Completed' : 'In Progress'
        }], { session });
        if (recycled) {
          // Use the same credit logic as the live workflow and match the seed acknowledgement to it.
          const points = await addRewardPoints(pickup, record, category.pointsPerKg, session);
          await record.save({ session });
          waste.recycledWeight = weight;
          waste.finalReward = points;
          pickup.totalReward = points;
          await pickup.save({ session });
          await Certificate.create([{
            certificateId: pickup.trackingId.replace('ECO-', 'ECO-CERT-'), userId: user._id, pickupId: pickup._id,
            customerName: user.name, trackingId: pickup.trackingId, centreName: centre.name,
            recycledWeight: weight, categories: [category.name], issuedAt: pickup.completedAt
          }], { session });
        }
      }
      await waste.save({ session });
      // Add a notification that reflects this demo pickup state.
      await Notification.create([{ userId: user._id, title: 'Pickup ' + status.toLowerCase(), message: pickup.trackingId, type: 'pickup', referenceId: pickup._id }], { session });
    }

    // Demonstrate one successful voucher while preserving reward stock and wallet totals.
    const redeemingUser = customers[0];
    const reward = rewards[0];
    const wallet = await Wallet.findOneAndUpdate({ userId: redeemingUser._id, balance: { $gte: reward.requiredPoints } }, { $inc: { balance: -reward.requiredPoints, totalRedeemed: reward.requiredPoints } }, { session, returnDocument: 'after' });
    const [redemption] = await Redemption.create([{
      userId: redeemingUser._id, rewardId: reward._id, rewardName: reward.name, pointsUsed: reward.requiredPoints,
      voucherCode: 'ECO-DEMO-NOTEBOOK', expiryDate: reward.expiryDate
    }], { session });
    await Transaction.create([{
      userId: redeemingUser._id, walletId: wallet._id, transactionType: 'Reward Redemption', direction: 'debit',
      points: reward.requiredPoints, description: reward.name, referenceId: redemption._id, referenceType: 'Redemption',
      transactionReference: 'REDEEM-' + redemption._id
    }], { session });
    await Reward.updateOne({ _id: reward._id }, { $inc: { availableQuantity: -1 } }, { session });
    // Create a few example support tickets linked to fictional customers.
    await SupportTicket.insertMany(customers.slice(0, 3).map((user, index) => ({
      userId: user._id, contactName: user.name, contactEmail: user.email,
      subject: ['Preparing devices for pickup', 'Updating a collection time', 'Finding a demo voucher'][index],
      category: ['Other issue', 'Pickup issue', 'Reward issue'][index],
      description: 'Sample support message for the demo workspace.', status: ['Open', 'In Progress', 'Resolved'][index],
      replies: index > 0 ? [{ userId: admin._id, message: 'EcoBridge Support is reviewing your request.', date: new Date() }] : []
    })), { session });
  });
  console.log('EcoBridge demonstration data created. See README.md for demo accounts.');
}

try { await seed(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
