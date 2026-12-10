import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AdminAuditLog from '../models/AdminAuditLog.js';
import Booking from '../models/Booking.js';
import Listing from '../models/Listing.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { migrateAdminQueryIndexes } from '../scripts/migrateAdminQueryIndexes.js';

let mongoServer;

beforeAll(async () => {
  mongoose.set('autoIndex', false);
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
  mongoose.set('autoIndex', true);
});

test('creates the bounded-query indexes idempotently without dropping existing indexes', async () => {
  const firstRun = await migrateAdminQueryIndexes();
  const secondRun = await migrateAdminQueryIndexes();

  expect(firstRun.checked).toBe(6);
  expect(firstRun.created).toBeGreaterThanOrEqual(1);
  expect(firstRun.created).toBeLessThanOrEqual(6);
  expect(secondRun).toEqual({ created: 0, checked: 6 });

  for (const model of [User, Listing, Booking, Payment, Review]) {
    const indexes = await model.collection.indexes();
    expect(indexes.some((index) => (
      index.key.createdAt === -1
    ))).toBe(true);
  }
  const auditIndexes = await AdminAuditLog.collection.indexes();
  expect(auditIndexes.some((index) => (
    index.key.entityType === 1 &&
    index.key.action === 1 &&
    index.key.entityId === 1
  ))).toBe(true);
});

