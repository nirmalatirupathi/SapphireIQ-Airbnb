import { jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const deleteCloudinaryImage = jest.fn();

await jest.unstable_mockModule('../utils/cloudinaryImages.js', () => ({
  deleteCloudinaryImage,
}));

const {
  enqueue,
  clearQueue,
  getPending,
  getPendingCount,
  processQueue,
  recoverExhausted,
  startCleanupQueue,
  CLOUDINARY_CLEANUP_INTERVAL_MS,
  DEFAULT_MAX_ATTEMPTS,
} = await import('../services/cloudinaryCleanupQueue.js');

const { default: CloudinaryCleanupJob } = await import('../models/CloudinaryCleanupJob.js');

let mongoServer;

describe('cloudinaryCleanupQueue', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await CloudinaryCleanupJob.init();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await clearQueue();
    deleteCloudinaryImage.mockReset();
    deleteCloudinaryImage.mockResolvedValue({ result: 'ok' });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('enqueue', () => {
    test('adds a pending deletion job to MongoDB', async () => {
      expect(await enqueue('sapphireiq/profiles/old')).toBe(true);
      expect(await getPendingCount()).toBe(1);
      const jobs = await getPending();
      expect(jobs[0]).toMatchObject({
        publicId: 'sapphireiq/profiles/old',
        attempt: 0,
        maxAttempts: DEFAULT_MAX_ATTEMPTS,
        lastError: '',
        claimedUntil: null,
        claimedBy: null,
      });
      expect(jobs[0].nextRetryAt).toBeDefined();
    });

    test('rejects empty or non-string public IDs', async () => {
      expect(await enqueue('')).toBe(false);
      expect(await enqueue(null)).toBe(false);
      expect(await enqueue(undefined)).toBe(false);
      expect(await enqueue(123)).toBe(false);
      expect(await getPendingCount()).toBe(0);
    });

    test('does not deduplicate repeated public IDs', async () => {
      await enqueue('sapphireiq/listings/one');
      await enqueue('sapphireiq/listings/one');
      expect(await getPendingCount()).toBe(2);
    });

    test('stores creation time and next retry time', async () => {
      await enqueue('sapphireiq/profiles/timed');
      const jobs = await getPending();
      expect(jobs[0].createdAt).toBeDefined();
      expect(jobs[0].nextRetryAt).toBeDefined();
    });

    test('retries a failed insert once and reports when the job is not stored', async () => {
      const create = jest.spyOn(CloudinaryCleanupJob, 'create').mockRejectedValue(new Error('db down'));

      expect(await enqueue('sapphireiq/profiles/unsaved')).toBe(false);
      expect(create).toHaveBeenCalledTimes(2);
      expect(await getPendingCount()).toBe(0);
      expect(console.error).toHaveBeenCalledWith(
        'Cloudinary cleanup enqueue failed',
        expect.objectContaining({ publicId: 'sapphireiq/profiles/unsaved' })
      );
    });
  });

  describe('processQueue', () => {
    test('deletes a pending image successfully and removes the job from MongoDB', async () => {
      await enqueue('sapphireiq/profiles/old');

      await processQueue();

      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(1);
      expect(deleteCloudinaryImage).toHaveBeenCalledWith('sapphireiq/profiles/old');
      expect(await getPendingCount()).toBe(0);
      expect(await CloudinaryCleanupJob.countDocuments({})).toBe(0);
    });

    test('does nothing when the queue is empty', async () => {
      await processQueue();
      expect(deleteCloudinaryImage).not.toHaveBeenCalled();
      expect(await getPendingCount()).toBe(0);
    });

    test('skips entries whose retry time has not yet arrived', async () => {
      await enqueue('sapphireiq/profiles/future');
      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/future' });
      job.nextRetryAt = new Date(Date.now() + 1000000);
      await job.save();

      await processQueue();

      expect(deleteCloudinaryImage).not.toHaveBeenCalled();
      expect(await getPendingCount()).toBe(1);
    });

    test('retries a failing deletion with backoff and removes it on eventual success', async () => {
      deleteCloudinaryImage
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue({ result: 'ok' });
      await enqueue('sapphireiq/profiles/retry');

      await processQueue();
      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(1);
      expect(await getPendingCount()).toBe(1);

      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/retry' });
      expect(job.attempt).toBe(1);
      job.nextRetryAt = new Date();
      await job.save();

      await processQueue();
      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(2);
      expect(await getPendingCount()).toBe(1);

      const job2 = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/retry' });
      expect(job2.attempt).toBe(2);
      job2.nextRetryAt = new Date();
      await job2.save();

      await processQueue();
      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(3);
      expect(await getPendingCount()).toBe(0);
    });

    test('stops retrying after max attempts and removes the job', async () => {
      deleteCloudinaryImage.mockRejectedValue(new Error('persistent failure'));
      await enqueue('sapphireiq/listings/orphan');

      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/listings/orphan' });
      for (let i = 0; i < DEFAULT_MAX_ATTEMPTS; i += 1) {
        job.nextRetryAt = new Date();
        job.claimedUntil = null;
        job.claimedBy = null;
        await job.save();
        await processQueue();
      }

      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(DEFAULT_MAX_ATTEMPTS);
      expect(await getPendingCount()).toBe(0);
      const exhausted = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/listings/orphan' });
      expect(exhausted.status).toBe('exhausted');
      expect(exhausted.attempt).toBe(DEFAULT_MAX_ATTEMPTS);
      expect(exhausted.claimedBy).toBeNull();
      expect(exhausted.lastError).toContain('persistent failure');
      expect(console.error).toHaveBeenCalledWith(
        'Cloudinary cleanup max attempts reached',
        expect.objectContaining({
          publicId: 'sapphireiq/listings/orphan',
          attempts: DEFAULT_MAX_ATTEMPTS,
        })
      );

      await processQueue();
      expect(deleteCloudinaryImage).toHaveBeenCalledTimes(DEFAULT_MAX_ATTEMPTS);

      expect(await recoverExhausted('sapphireiq/listings/orphan')).toBe(true);
      deleteCloudinaryImage.mockResolvedValue({ result: 'ok' });
      await processQueue();
      expect(await CloudinaryCleanupJob.countDocuments({ publicId: 'sapphireiq/listings/orphan' })).toBe(0);
    });

    test('applies increasing exponential backoff between retries', async () => {
      deleteCloudinaryImage.mockRejectedValue(new Error('fail'));
      await enqueue('sapphireiq/profiles/backoff');
      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/backoff' });

      job.nextRetryAt = new Date();
      await job.save();
      await processQueue();
      let afterFirst = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/backoff' });
      let delay1 = afterFirst.nextRetryAt.getTime() - Date.now();

      afterFirst.nextRetryAt = new Date();
      await afterFirst.save();
      await processQueue();
      const afterSecond = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/backoff' });
      const delay2 = afterSecond.nextRetryAt.getTime() - Date.now();

      expect(delay2).toBeGreaterThan(delay1);
    });
  });

  describe('persistence across restarts', () => {
    test('jobs remain in MongoDB after a scheduler stop and restart', async () => {
      await enqueue('sapphireiq/profiles/persistent');
      expect(await getPendingCount()).toBe(1);

      const stop1 = await startCleanupQueue({
        runQueue: jest.fn().mockResolvedValue(undefined),
        intervalMs: 10000,
      });
      await stop1();

      expect(await getPendingCount()).toBe(1);
      const jobs = await getPending();
      expect(jobs[0].publicId).toBe('sapphireiq/profiles/persistent');
    });

    test('a new queue instance can claim and process existing jobs', async () => {
      deleteCloudinaryImage.mockResolvedValue({ result: 'ok' });
      await enqueue('sapphireiq/profiles/restart-recovery');

      const stop = await startCleanupQueue();
      await new Promise((resolve) => setTimeout(resolve, 50));
      await stop();

      expect(await getPendingCount()).toBe(0);
      expect(deleteCloudinaryImage).toHaveBeenCalledWith('sapphireiq/profiles/restart-recovery');
    });
  });

  describe('duplicate processing prevention', () => {
    test('does not process a job with an active lease', async () => {
      deleteCloudinaryImage.mockResolvedValue({ result: 'ok' });
      await enqueue('sapphireiq/profiles/leased');

      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/leased' });
      job.claimedUntil = new Date(Date.now() + 1000000);
      job.claimedBy = 'other-instance';
      await job.save();

      await processQueue();

      expect(deleteCloudinaryImage).not.toHaveBeenCalled();
      expect(await getPendingCount()).toBe(1);
    });

    test('lets only one of two concurrent workers delete a job', async () => {
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const claims = [];
      deleteCloudinaryImage.mockImplementation((publicId) => {
        claims.push(publicId);
        return gate.then(() => ({ result: 'ok' }));
      });
      await enqueue('sapphireiq/profiles/once');

      const run = Promise.all([
        processQueue({ workerId: 'worker-a' }),
        processQueue({ workerId: 'worker-b' }),
      ]);

      const deadline = Date.now() + 1000;
      while (claims.length < 1 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(claims).toEqual(['sapphireiq/profiles/once']);

      release();
      await run;
      expect(claims).toEqual(['sapphireiq/profiles/once']);
      expect(await getPendingCount()).toBe(0);
    });

    test('processes a job after its lease expires', async () => {
      deleteCloudinaryImage.mockResolvedValue({ result: 'ok' });
      await enqueue('sapphireiq/profiles/expired-lease');

      const job = await CloudinaryCleanupJob.findOne({ publicId: 'sapphireiq/profiles/expired-lease' });
      job.claimedUntil = new Date(Date.now() - 1000);
      job.claimedBy = 'other-instance';
      await job.save();

      await processQueue();

      expect(deleteCloudinaryImage).toHaveBeenCalledWith('sapphireiq/profiles/expired-lease');
      expect(await getPendingCount()).toBe(0);
    });
  });

  describe('startCleanupQueue', () => {
    test('schedules the queue processor and stops on demand', async () => {
      const runQueue = jest.fn().mockResolvedValue(undefined);
      const scheduleTimeout = jest.fn();
      const clearScheduledTimeout = jest.fn();

      const stop = await startCleanupQueue({
        runQueue,
        intervalMs: 100,
        scheduleTimeout,
        clearScheduledTimeout,
      });

      expect(scheduleTimeout).toHaveBeenCalledTimes(1);

      await stop();

      expect(clearScheduledTimeout).toHaveBeenCalledTimes(1);
    });

    test('does not reschedule after being stopped', async () => {
      const runQueue = jest.fn().mockResolvedValue(undefined);
      const scheduleTimeout = jest.fn();
      const clearScheduledTimeout = jest.fn();

      const stop = await startCleanupQueue({
        runQueue,
        intervalMs: 100,
        scheduleTimeout,
        clearScheduledTimeout,
      });

      await stop();

      const run = scheduleTimeout.mock.calls[0][0];
      runQueue.mockClear();
      await run();
      expect(runQueue).not.toHaveBeenCalled();
      expect(scheduleTimeout).toHaveBeenCalledTimes(1);
    });
  });

  describe('constants', () => {
    test('exports expected retry configuration constants', () => {
      expect(CLOUDINARY_CLEANUP_INTERVAL_MS).toBe(60 * 1000);
      expect(DEFAULT_MAX_ATTEMPTS).toBe(5);
    });
  });
});

