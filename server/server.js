import 'dotenv/config';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/db.js';
import BookingNight from './models/BookingNight.js';
import Payment from './models/Payment.js';
import StripeWebhookEvent from './models/StripeWebhookEvent.js';
import Listing from './models/Listing.js';
import Review from './models/Review.js';
import { startBookingCompletionScheduler } from './services/bookingCompletionScheduler.js';
import { startCleanupQueue } from './services/cloudinaryCleanupQueue.js';

import { validateEnvironment } from './config/env.js';

const PORT = process.env.PORT || 5000;
let httpServer;
let shuttingDown = false;
let stopBookingCompletionScheduler;
let stopCleanupQueue;

const isLegacyReviewUniqueIndex = (index) =>
  index.unique === true &&
  Object.keys(index.key || {}).length === 2 &&
  index.key.listing === 1 &&
  index.key.guest === 1;

const isReviewBookingUniqueIndex = (index) =>
  Object.keys(index.key || {}).length === 1 &&
  index.key.booking === 1 &&
  index.unique === true &&
  index.partialFilterExpression?.booking?.$type === 'objectId';

const stopCompletionScheduler = async () => {
  if (!stopBookingCompletionScheduler) return;
  const stop = stopBookingCompletionScheduler;
  stopBookingCompletionScheduler = undefined;
  await stop();
};

const stopCleanup = async () => {
  if (!stopCleanupQueue) return;
  const stop = stopCleanupQueue;
  stopCleanupQueue = undefined;
  await stop();
};

const closeServer = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully`);

  await stopCompletionScheduler();
  await stopCleanup();

  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  process.exit(0);
};

export const startServer = async () => {
  validateEnvironment();
  await connectDB();
  await Promise.all([
    BookingNight.createIndexes(),
    Payment.createIndexes(),
    StripeWebhookEvent.createIndexes(),
    Listing.createIndexes(),
  ]);
  const reviewIndexes = await Review.collection.indexes();
  if (reviewIndexes.some(isLegacyReviewUniqueIndex)) {
    throw new Error(
      'Legacy review uniqueness index detected; run scripts/migrateReviewBookingIndex.js before startup'
    );
  }
  if (!reviewIndexes.some(isReviewBookingUniqueIndex)) {
    throw new Error(
      'Review booking uniqueness index is missing; run scripts/migrateReviewBookingIndex.js before startup'
    );
  }

  stopBookingCompletionScheduler = startBookingCompletionScheduler();
  stopCleanupQueue = startCleanupQueue();

  mongoose.connection.on('disconnected', () => {
    if (!shuttingDown) {
      console.error('MongoDB disconnected unexpectedly');
      void stopCompletionScheduler();
      void stopCleanup();
      if (httpServer) {
        httpServer.close(() => process.exit(1));
      } else {
        process.exit(1);
      }
    }
  });

  httpServer = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  httpServer.on('error', async (error) => {
    console.error(`Server failed to listen: ${error.code || error.message}`);
    await stopCompletionScheduler();
    await stopCleanup();
    await mongoose.disconnect();
    process.exit(1);
  });

  return httpServer;
};

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryUrl) {
  startServer().catch((error) => {
    console.error(`Startup failed: ${error.message}`);
    process.exit(1);
  });

  process.once('SIGTERM', () => void closeServer('SIGTERM'));
  process.once('SIGINT', () => void closeServer('SIGINT'));
}

export default app;