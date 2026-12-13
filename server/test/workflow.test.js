import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { app } from '../app.js';
import { RecyclingCentre, User, timeSlots } from '../models/waste.js';
import { today } from '../utils/http.js';

const uri = process.env.ECOBRIDGE_TEST_URI;
const password = 'TestEcoBridge!24';
const address = { address: 'Baner Road', state: 'Maharashtra', district: 'Pune', city: 'Pune', pinCode: '411045' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=', 'base64');

test('EcoBridge role workflows on a MongoDB replica set', { skip: !uri }, async t => {
  process.env.JWT_SECRET = 'integration-only-jwt-secret-with-more-than-32-bytes';
  process.env.CLOUDINARY_CLOUD_NAME = 'ecobridge-test';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';
  const uploaded = [];
  const deleted = [];
  // Exercise Multer and our upload integration with Cloudinary's network calls stubbed.
  t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => ({
    end(bytes) {
      const format = bytes.toString('ascii', 0, 5) === '%PDF-' ? 'pdf' : 'png';
      const public_id = options.folder + '/' + randomUUID();
      uploaded.push({ options, public_id });
      callback(null, { format, public_id, secure_url: 'https://example.test/' + public_id + '.' + format });
    }
  }));
  t.mock.method(cloudinary.uploader, 'destroy', async publicId => { deleted.push(publicId); });
  t.mock.method(cloudinary.utils, 'private_download_url', publicId => 'https://example.test/signed/' + publicId);

  const database = 'ecobridge_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(uri, { dbName: database, serverSelectionTimeoutMS: 6000 });
  t.after(async () => {
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()));

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const sessions = {};

  async function request(method, path, actor, body, expected = 200) {
    const headers = {};
    if (actor) headers.cookie = sessions[actor];
    if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json';
    const response = await fetch(base + path, {
      method, headers, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json();
    assert.equal(response.status, expected, method + ' ' + path + ' ' + JSON.stringify(result));
    assert.equal(result.success, expected < 400);
    return { data: result.data, cookie: response.headers.get('set-cookie') };
  }

  const get = async (path, actor, status) => (await request('GET', path, actor, undefined, status)).data;
  const put = async (path, actor, body, status) => (await request('PUT', path, actor, body, status)).data;
  const post = async (path, actor, body, status = 201) => (await request('POST', path, actor, body, status)).data;
  const remove = async (path, actor, status) => (await request('DELETE', path, actor, undefined, status)).data;
  const newAccount = (name, role) => ({ name, role, address, email: name + '@example.test', mobile: '9876504321', password, confirmPassword: password });
  const form = values => {
    const result = new FormData();
    for (const [key, value] of Object.entries(values)) result.append(key, value);
    return result;
  };
  async function login(actor) {
    const result = await request('POST', '/auth/login', null, { email: actor + '@example.test', password });
    assert.match(result.cookie, /HttpOnly/);
    assert.equal(result.data.password, undefined);
    sessions[actor] = result.cookie.split(';')[0];
    return result.data;
  }

  // Create an isolated administrator fixture and use the registration API for all operational accounts.
  await User.create({ ...newAccount('admin', 'admin'), password: await bcrypt.hash(password, 4), approvalStatus: 'approved' });
  let customer;
  let collector;
  let recycler;
  let category;
  let centre;
  let waste;
  let pickup;
  let record;
  let reward;
  const pickupForm = () => ({
    wasteIds: [waste._id], customerName: customer.name, contactNumber: customer.mobile, pickupAddress: address,
    preferredDate: today(), preferredTime: timeSlots[0]
  });

  await t.test('health, authentication, approvals and private uploads', async () => {
    assert.equal((await get('/health')).database, 'connected');
    assert.equal((await get('/public/statistics')).users, 1);
    await post('/auth/register', null, newAccount('prevent-admin', 'admin'), 400);
    await post('/auth/register', null, newAccount('customer', 'customer'));
    await post('/auth/register', null, newAccount('other-customer', 'customer'));
    await post('/auth/register', null, newAccount('collector', 'collector'));
    await post('/auth/register', null, newAccount('recycler', 'recycler'));
    await post('/auth/register', null, newAccount('customer', 'customer'), 409);
    await post('/auth/login', null, { email: 'customer@example.test', password: 'incorrect' }, 401);
    await login('admin');
    await login('other-customer');
    customer = await login('customer');
    collector = await login('collector');
    recycler = await login('recycler');
    await get('/auth/me', null, 401);
    await get('/collector/dashboard', 'collector', 403);
    await get('/admin/users', 'customer', 403);
    await get('/centres/my-centre', 'recycler');
    assert.equal((await get('/wallet', 'customer')).wallet.balance, 0);
    await put('/admin/users/' + collector._id + '/approval', 'admin', { approvalStatus: 'approved' });
    await put('/admin/users/' + recycler._id + '/approval', 'admin', { approvalStatus: 'approved' });
    category = await post('/categories', 'admin', { name: 'Laptops', description: 'Laptop recycling', acceptedItems: ['Laptops'], pointsPerKg: 80 });
    const centreForm = form({
      name: 'Pune Test Centre', organizationName: 'Test Recycler', contactPerson: 'Recycler', email: 'centre@example.test',
      mobile: '9876504321', address: JSON.stringify(address), acceptedCategories: JSON.stringify([category._id]),
      processingCapacity: 250, operatingHours: '9 AM–6 PM', certificationNumber: 'TEST-1'
    });
    centreForm.append('documents', new Blob(['%PDF-1.5 test fixture'], { type: 'application/pdf' }), 'verification.pdf');
    centre = await post('/centres', 'recycler', centreForm);
    assert.deepEqual(await get('/centres'), []);
    const document = centre.verificationDocuments[0];
    assert.equal(document.deliveryType, 'authenticated');
    await get('/centres/' + centre._id + '/documents/' + document._id, 'customer', 403);
    assert.match((await get('/centres/' + centre._id + '/documents/' + document._id, 'admin')).url, /signed/);
    await put('/admin/centres/' + centre._id + '/approval', 'admin', { approvalStatus: 'approved' });
    assert.equal((await get('/centres/' + centre._id)).verificationDocuments, undefined);
    assert.equal((await get('/public/statistics')).centres, 1);
  });

  await t.test('waste CRUD, file validation and ownership', async () => {
    const wasteInfo = { categoryId: category._id, productName: 'Laptop', quantity: 1, estimatedWeight: 5, condition: 'Damaged' };
    const invalid = form(wasteInfo);
    invalid.append('images', new Blob(['fake image'], { type: 'image/png' }), 'not-real.png');
    await post('/waste', 'customer', invalid, 400);
    const tooLarge = form(wasteInfo);
    tooLarge.append('images', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'oversize.png');
    await post('/waste', 'customer', tooLarge, 400);
    const wasteForm = form(wasteInfo);
    wasteForm.append('images', new Blob([png], { type: 'image/png' }), 'laptop.png');
    const registration = await post('/waste', 'customer', wasteForm);
    assert.match(registration.images[0].url, /ecobridge\/waste/);
    await get('/waste/' + registration._id, 'other-customer', 404);
    waste = await put('/waste/' + registration._id, 'customer', { ...wasteInfo, productName: 'Test laptop', keptImages: [] });
    assert.ok(deleted.includes(registration.images[0].publicId));
    assert.equal((await get('/waste/my-waste?search=laptops&limit=1', 'customer')).total, 1);
    const temporary = await post('/waste', 'customer', { ...wasteInfo, productName: 'Removable laptop' });
    await remove('/waste/' + temporary._id, 'customer');
    await get('/waste/' + temporary._id, 'customer', 404);
    await remove('/categories/' + category._id, 'admin', 409);
  });

  await t.test('cancellation releases items and concurrent requests cannot double-book them', async () => {
    const cancelled = await post('/pickups', 'customer', pickupForm());
    assert.equal((await put('/pickups/' + cancelled._id + '/cancel', 'customer', { reason: 'Changed plans' })).status, 'Cancelled');
    assert.equal((await get('/waste/' + waste._id, 'customer')).activePickupId, null);
    const results = await Promise.allSettled([post('/pickups', 'customer', pickupForm()), post('/pickups', 'customer', pickupForm())]);
    const successful = results.filter(item => item.status === 'fulfilled');
    assert.equal(successful.length, 1);
    assert.match(results.find(item => item.status === 'rejected').reason.message, /409/);
    pickup = successful[0].value;
    await get('/pickups/' + pickup._id, 'other-customer', 404);
    assert.equal((await get('/wallet', 'customer')).wallet.balance, 0);
  });

  await t.test('approve, assign, scan, verify, report failed attempt, collect and deliver', async () => {
    const id = pickup._id;
    await put('/admin/pickups/' + id + '/assign', 'admin', { collectorId: collector._id, recyclingCentreId: centre._id }, 409);
    await get('/pickups/scan/' + pickup.trackingId, 'collector', 404);
    await put('/admin/pickups/' + id + '/approve', 'admin', {});
    await put('/admin/pickups/' + id + '/assign', 'admin', { collectorId: collector._id, recyclingCentreId: centre._id });
    const qr = await get('/pickups/' + id + '/qr-code', 'collector');
    assert.ok(qr.qrCode.startsWith('data:image/png;base64,'));
    const publicView = await get('/tracking/' + pickup.trackingId);
    assert.equal(publicView.pickupAddress, undefined);
    assert.equal(publicView.statusHistory[0].updatedUser, undefined);
    assert.equal((await get('/pickups/scan/' + pickup.trackingId, 'collector'))._id, id);
    assert.equal((await get('/pickups/scan/' + pickup.trackingId, 'recycler'))._id, id);
    await put('/collector/pickups/' + id + '/collect', 'collector', {}, 409);
    await put('/collector/pickups/' + id + '/status', 'collector', { status: 'Scheduled' });
    await put('/collector/pickups/' + id + '/status', 'collector', { status: 'Out for Pickup' });
    await post('/collector/pickups/' + id + '/report-issue', 'collector', { reason: 'Customer unavailable' });
    assert.equal((await get('/admin/pickups?failed=true', 'admin')).total, 1);
    await put('/admin/pickups/' + id + '/reschedule', 'admin', { preferredDate: today(), preferredTime: timeSlots[1] });
    await put('/collector/pickups/' + id + '/status', 'collector', { status: 'Out for Pickup' });
    const verify = form({ items: JSON.stringify([{ wasteId: waste._id, accepted: true, condition: 'Damaged', weight: 5, quantity: 1, proofIndex: 0 }]) });
    verify.append('proof', new Blob([png], { type: 'image/png' }), 'proof.png');
    await put('/collector/pickups/' + id + '/verify', 'collector', verify);
    await put('/collector/pickups/' + id + '/collect', 'collector', {});
    await put('/pickups/' + id + '/cancel', 'customer', {}, 409);
    await put('/collector/pickups/' + id + '/deliver', 'collector', {});
    assert.equal((await get('/recycler/incoming', 'recycler')).total, 1);
  });

  await t.test('receipt, recycling, duplicate credit prevention, acknowledgement and impact', async () => {
    const receipt = { pickupId: pickup._id, items: [{ wasteId: waste._id, weight: 5 }] };
    await post('/recycler/receive', 'recycler', receipt);
    await post('/recycler/receive', 'recycler', receipt, 409);
    assert.equal((await get('/recycler/incoming', 'recycler')).total, 0);
    record = (await get('/recycler/records?status=Received', 'recycler')).items[0];
    await put('/recycler/records/' + record._id + '/start', 'recycler', {});
    await put('/recycler/records/' + record._id + '/progress', 'recycler', { progress: 'Disassembly started' });
    const details = { recycledWeight: 5, rejectedWeight: 0, recyclingMethod: 'Disassembly', recoveredMaterials: 'Copper' };
    await put('/recycler/records/' + record._id + '/complete', 'recycler', { ...details, recycledWeight: 6 }, 400);
    await put('/recycler/records/' + record._id + '/complete', 'recycler', { ...details, recycledWeight: 3, rejectedWeight: 2 }, 400);
    const result = await put('/recycler/records/' + record._id + '/complete', 'recycler', details);
    assert.equal(result.rewardPoints, 400);
    await put('/recycler/records/' + record._id + '/complete', 'recycler', details, 409);
    assert.equal((await get('/wallet', 'customer')).wallet.balance, 400);
    assert.equal((await get('/wallet/transactions', 'customer')).total, 1);
    assert.equal((await get('/wallet/transactions', 'customer')).items[0].appliedRewardRate, 80);
    assert.equal((await get('/pickups/' + pickup._id, 'customer')).status, 'Completed');
    assert.ok((await get('/notifications?limit=100', 'customer')).items.some(item => item.title === 'Reward points credited'));
    const certificate = (await get('/certificates', 'customer')).items[0];
    assert.ok((await get('/certificates/' + certificate._id, 'customer')).qrCode);
    await get('/certificates/' + certificate._id, 'other-customer', 404);
    const verified = await get('/certificates/verify/' + certificate.certificateId);
    assert.equal(verified.customerName, undefined);
    assert.equal(verified.recycledWeight, 5);
    const impact = await get('/customer/impact', 'customer');
    assert.equal(impact.weight, 5);
    assert.equal(impact.items, 1);
    assert.ok(impact.badges.some(item => item.name === 'Eco Beginner' && item.earned));
    assert.equal((await get('/public/statistics')).points, 400);
    const feedback = { pickupId: pickup._id, rating: 5, collectionExperience: 'Good', recyclingExperience: 'Easy' };
    await post('/feedback', 'customer', feedback);
    await post('/feedback', 'customer', feedback, 409);
  });

  await t.test('redemption, stock rollback and audited adjustment', async () => {
    reward = await post('/admin/rewards', 'admin', { name: 'Demo voucher', description: 'Example', terms: 'Demo only', availableQuantity: 2, requiredPoints: 250 });
    const redemption = await post('/rewards/' + reward._id + '/redeem', 'customer', {});
    assert.match(redemption.voucherCode, /^ECO-DEMO-/);
    assert.equal((await get('/redemptions/my-redemptions', 'customer')).total, 1);
    await post('/rewards/' + reward._id + '/redeem', 'customer', {}, 409);
    assert.equal((await get('/rewards/' + reward._id)).availableQuantity, 1);
    assert.equal((await get('/wallet', 'customer')).wallet.balance, 150);
    await post('/admin/wallet-adjustment', 'admin', { userId: customer._id, points: 151, direction: 'debit', reason: 'Review' }, 409);
    const change = await post('/admin/wallet-adjustment', 'admin', { userId: customer._id, points: 5, direction: 'credit', reason: 'Test ledger entry' });
    assert.equal(change.transaction.transactionType, 'Admin Adjustment');
    assert.equal(change.wallet.balance, 155);
    await remove('/admin/rewards/' + reward._id, 'admin');
    await get('/rewards/' + reward._id, null, 404);
    assert.equal((await get('/redemptions/my-redemptions', 'customer')).total, 1);
  });

  await t.test('a multi-category pickup rounds each credit and finishes once under parallel completion', async () => {
    const cables = await post('/categories', 'admin', { name: 'Cables', description: 'Cables', acceptedItems: ['Cables'], pointsPerKg: 25 });
    // Let the existing test centre receive the second category.
    await RecyclingCentre.updateOne({ _id: centre._id }, { $addToSet: { acceptedCategories: cables._id } });
    const items = [];
    for (const material of [category, cables]) {
      const item = await post('/waste', 'customer', {
        categoryId: material._id, productName: 'Small amount of ' + material.name, estimatedWeight: 0.15, quantity: 1, condition: 'Damaged'
      });
      items.push(item);
    }
    const extra = await post('/pickups', 'customer', { ...pickupForm(), wasteIds: items.map(item => item._id) });
    const adminPath = '/admin/pickups/' + extra._id;
    const collectorPath = '/collector/pickups/' + extra._id;
    await put(adminPath + '/approve', 'admin', {});
    await put(adminPath + '/assign', 'admin', { collectorId: collector._id, recyclingCentreId: centre._id });
    await put(collectorPath + '/status', 'collector', { status: 'Scheduled' });
    await put(collectorPath + '/status', 'collector', { status: 'Out for Pickup' });
    await put(collectorPath + '/verify', 'collector', { items: items.map(item => ({ wasteId: item._id, accepted: true, weight: 0.15, quantity: 1, condition: 'Damaged' })) });
    await put(collectorPath + '/collect', 'collector', {});
    await put(collectorPath + '/deliver', 'collector', {});
    await post('/recycler/receive', 'recycler', { pickupId: extra._id, items: items.map(item => ({ wasteId: item._id, weight: 0.15 })) });
    const { items: records } = await get('/recycler/records?pickupId=' + extra._id, 'recycler');
    for (const item of records) await put('/recycler/records/' + item._id + '/start', 'recycler', {});
    await Promise.all(records.map(item => put('/recycler/records/' + item._id + '/complete', 'recycler', {
      recycledWeight: 0.15, rejectedWeight: 0, recyclingMethod: 'Material separation'
    })));
    const done = await get('/pickups/' + extra._id, 'customer');
    assert.equal(done.status, 'Completed');
    assert.equal(done.totalReward, 16);
    assert.equal((await get('/wallet', 'customer')).wallet.balance, 171);
    const certificates = (await get('/certificates', 'customer')).items;
    assert.equal(certificates.filter(certificate => certificate.pickupId === extra._id).length, 1);
  });

  await t.test('support, account status and notification controls', async () => {
    const ticket = await post('/support', 'customer', { pickupId: pickup._id, category: 'Pickup issue', subject: 'Test receipt', description: 'Please review my pickup.' });
    await get('/support/' + ticket._id, 'other-customer', 404);
    await post('/support/' + ticket._id + '/reply', 'admin', { message: 'Receipt confirmed.' });
    await put('/admin/support/' + ticket._id + '/status', 'admin', { status: 'Resolved' });
    assert.equal((await get('/support/' + ticket._id, 'customer')).replies[0].message, 'Receipt confirmed.');
    await post('/public/contact', null, { name: 'Public contact', email: 'public@example.test', subject: 'Question', description: 'Contact form message.' });
    await put('/admin/settings', 'admin', { contactEmail: 'support@example.test', badgeWeights: [5, 25, 50, 100] });
    assert.equal((await get('/public/settings')).contactEmail, 'support@example.test');
    await put('/notifications/read-all', 'customer', {});
    const notifications = await get('/notifications', 'customer');
    assert.equal(notifications.unread, 0);
    await remove('/notifications/' + notifications.items[0]._id, 'other-customer', 404);
    await remove('/notifications/' + notifications.items[0]._id, 'customer');
    await put('/admin/users/' + customer._id + '/status', 'admin', { status: 'inactive' });
    await get('/auth/me', 'customer', 403);
    assert.ok(uploaded.some(file => file.options.folder === 'ecobridge/collection-proof'));
  });

  await t.test('profile replacement and a password change invalidate old sessions', async () => {
    const edits = { name: 'Updated customer', mobile: '9876512340', address };
    const profile = await put('/users/profile', 'other-customer', edits);
    assert.equal(profile.name, edits.name);
    for (let index = 0; index < 2; index++) {
      const upload = form({});
      upload.append('image', new Blob([png], { type: 'image/png' }), 'profile.png');
      const result = await put('/users/profile-image', 'other-customer', upload);
      if (index === 1) assert.ok(deleted.some(publicId => publicId.startsWith('ecobridge/profiles/')));
      assert.match(result.profileImage.url, /ecobridge\/profiles/);
    }
    const changed = 'ChangedEcoBridge!24';
    await put('/auth/change-password', 'other-customer', { currentPassword: password, password: changed, confirmPassword: changed });
    await get('/auth/me', 'other-customer', 401);
    await post('/auth/login', null, { email: 'other-customer@example.test', password }, 401);
    const response = await request('POST', '/auth/login', null, { email: 'other-customer@example.test', password: changed });
    assert.match(response.cookie, /HttpOnly/);
  });
});
