import { deleteCloudinaryImage } from '../utils/cloudinaryImages.js';
import CloudinaryCleanupJob from '../models/CloudinaryCleanupJob.js';

export const CLOUDINARY_CLEANUP_INTERVAL_MS = 60 * 1000;
export const DEFAULT_MAX_ATTEMPTS = 5;
export const BASE_RETRY_DELAY_MS = 1000;
export const CLAIM_LEASE_MS = 5 * 60 * 1000;

const instanceId = `${process.pid}-${Date.now()}`;
const ENQUEUE_ATTEMPTS = 2;

const retryDelayMs = (attempt) => BASE_RETRY_DELAY_MS * 2 ** Math.max(0, attempt - 1);

const pendingFilter = { status: { $ne: 'exhausted' } };

export const enqueue = async (publicId) => {
  if (typeof publicId !== 'string' || !publicId.trim()) {
    return false;
  }
  const trimmed = publicId.trim();
  let lastError;
  for (let tryNumber = 1; tryNumber <= ENQUEUE_ATTEMPTS; tryNumber += 1) {
    try {
      await CloudinaryCleanupJob.create({
        publicId: trimmed,
        attempt: 0,
        maxAttempts: DEFAULT_MAX_ATTEMPTS,
        nextRetryAt: new Date(),
        lastError: '',
        claimedUntil: null,
        claimedBy: null,
        status: 'pending',
      });
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  console.error('Cloudinary cleanup enqueue failed', {
    publicId: trimmed,
    name: lastError?.name || 'Error',
  });
  return false;
};

export const enqueueFailed = async (publicId, context) => {
  const queued = await enqueue(publicId);
  if (!queued) {
    console.error('Cloudinary cleanup job was not stored', {
      context: context || 'cleanup',
      publicId,
    });
  }
  return queued;
};

export const clearQueue = async () => {
  try {
    await CloudinaryCleanupJob.deleteMany({});
  } catch (error) {
    console.error('Cloudinary cleanup clearQueue failed', {
      name: error?.name || 'Error',
    });
  }
};

export const getPending = async () => {
  try {
    return await CloudinaryCleanupJob.find(pendingFilter)
      .sort({ createdAt: 1 })
      .lean();
  } catch (error) {
    console.error('Cloudinary cleanup getPending failed', {
      name: error?.name || 'Error',
    });
    return [];
  }
};

export const getPendingCount = async () => {
  try {
    return await CloudinaryCleanupJob.countDocuments(pendingFilter);
  } catch (error) {
    console.error('Cloudinary cleanup getPendingCount failed', {
      name: error?.name || 'Error',
    });
    return 0;
  }
};

export const recoverExhausted = async (publicId) => {
  if (typeof publicId !== 'string' || !publicId.trim()) {
    return false;
  }
  const result = await CloudinaryCleanupJob.updateMany(
    { publicId: publicId.trim(), status: 'exhausted' },
    {
      $set: {
        status: 'pending',
        attempt: 0,
        nextRetryAt: new Date(),
        lastError: '',
        claimedUntil: null,
        claimedBy: null,
      },
    }
  );
  return result.modifiedCount > 0;
};

export const processQueue = async ({ workerId = instanceId } = {}) => {
  try {
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + CLAIM_LEASE_MS);
    const jobs = [];

    for (;;) {
      const job = await CloudinaryCleanupJob.findOneAndUpdate(
        {
          status: { $ne: 'exhausted' },
          nextRetryAt: { $lte: now },
          $or: [
            { claimedUntil: null },
            { claimedUntil: { $lte: now } },
          ],
        },
        {
          $set: {
            claimedUntil: leaseUntil,
            claimedBy: workerId,
          },
        },
        { new: true }
      );
      if (!job) break;
      jobs.push(job);
    }

    for (const job of jobs) {
      try {
        await deleteCloudinaryImage(job.publicId);
        await CloudinaryCleanupJob.deleteOne({ _id: job._id });
      } catch (error) {
        job.attempt += 1;
        job.lastError = String(error?.message || error);
        if (job.attempt < job.maxAttempts) {
          job.nextRetryAt = new Date(now.getTime() + retryDelayMs(job.attempt));
          job.claimedUntil = null;
          job.claimedBy = null;
          await job.save();
        } else {
          job.status = 'exhausted';
          job.claimedUntil = null;
          job.claimedBy = null;
          await job.save();
          console.error('Cloudinary cleanup max attempts reached', {
            publicId: job.publicId,
            attempts: job.attempt,
            lastError: job.lastError,
          });
        }
      }
    }

    return true;
  } catch (error) {
    console.error('Cloudinary cleanup queue run failed', {
      name: error?.name || 'Error',
      code: error?.code,
    });
    return false;
  }
};

export const startCleanupQueue = ({
  runQueue = processQueue,
  intervalMs = CLOUDINARY_CLEANUP_INTERVAL_MS,
  scheduleTimeout = setTimeout,
  clearScheduledTimeout = clearTimeout,
} = {}) => {
  let stopped = false;
  let timer = null;
  let runningPromise = null;

  const scheduleNext = (delay) => {
    timer = scheduleTimeout(run, delay);
  };

  const run = async () => {
    if (stopped || runningPromise) return runningPromise;

    runningPromise = (async () => {
      try {
        await runQueue();
      } catch (error) {
        console.error('Cloudinary cleanup queue run failed', {
          name: error?.name || 'Error',
          code: error?.code,
        });
      } finally {
        runningPromise = null;
        if (!stopped) scheduleNext(intervalMs);
      }
    })();

    return runningPromise;
  };

  scheduleNext(0);

  return async () => {
    stopped = true;
    if (timer !== null) {
      clearScheduledTimeout(timer);
      timer = null;
    }
    if (runningPromise) {
      await runningPromise;
    }
  };
};


