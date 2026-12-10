import mongoose from 'mongoose';
import { pathToFileURL } from 'url';
import AdminAuditLog from '../models/AdminAuditLog.js';
import Booking from '../models/Booking.js';
import Listing from '../models/Listing.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import User from '../models/User.js';

const indexSpecifications = [
  { collection: User.collection, keys: { createdAt: -1 }, name: 'createdAt_admin_analytics_idx' },
  { collection: Listing.collection, keys: { createdAt: -1 }, name: 'createdAt_admin_analytics_idx' },
  { collection: Booking.collection, keys: { createdAt: -1 }, name: 'createdAt_admin_analytics_idx' },
  { collection: Payment.collection, keys: { createdAt: -1 }, name: 'createdAt_admin_analytics_idx' },
  { collection: Review.collection, keys: { createdAt: -1 }, name: 'createdAt_admin_analytics_idx' },
  {
    collection: AdminAuditLog.collection,
    keys: { entityType: 1, action: 1, entityId: 1 },
    name: 'entityType_action_entityId_admin_queue_idx',
  },
];

const hasSameKey = (existing, expected) => {
  const existingEntries = Object.entries(existing.key || {});
  const expectedEntries = Object.entries(expected);
  if (existingEntries.length !== expectedEntries.length) return false;
  return expectedEntries.every(([field, direction], index) => {
    const [existingField, existingDirection] = existingEntries[index];
    if (existingField !== field) return false;
    return expectedEntries.length === 1
      ? Math.abs(existingDirection) === Math.abs(direction)
      : existingDirection === direction;
  });
};

const listIndexes = async (collection) => {
  try {
    return await collection.indexes();
  } catch (error) {
    if (error.code === 26 || error.codeName === 'NamespaceNotFound') return [];
    throw error;
  }
};

const ensureIndex = async ({ collection, keys, name }) => {
  const existingIndexes = await listIndexes(collection);
  const existing = existingIndexes.find((index) => hasSameKey(index, keys));
  if (existing) {
    if (
      existing.sparse ||
      existing.partialFilterExpression ||
      existing.expireAfterSeconds !== undefined ||
      (Object.keys(keys).length > 1 && existing.unique)
    ) {
      throw new Error(
        `Existing index "${existing.name}" on "${collection.collectionName}" ` +
        'has incompatible options; review it before continuing.'
      );
    }
    return false;
  }
  await collection.createIndex(keys, { name });
  return true;
};

export const migrateAdminQueryIndexes = async () => {
  let created = 0;
  for (const specification of indexSpecifications) {
    if (await ensureIndex(specification)) created += 1;
  }
  return { created, checked: indexSpecifications.length };
};

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Admin query index migration requires MONGODB_URI from the process environment.');
    process.exitCode = 1;
  } else {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
      const result = await migrateAdminQueryIndexes();
      console.log(
        `Admin query indexes checked=${result.checked}; created=${result.created}.`
      );
    } catch (error) {
      console.error(`Admin query index migration failed (${error.name || 'Error'}).`);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}
