import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Booking from '../models/Booking.js';
import { completeEligibleBookings } from '../services/bookingCompletionService.js';
import {
  BOOKING_COMPLETION_INTERVAL_MS,
  startBookingCompletionScheduler,
} from '../services/bookingCompletionScheduler.js';

let mongoServer;
const referenceNow = new Date('2026-06-02T13:45:00.000Z');

const createBooking = (overrides = {}) =>
  Booking.create({
    listing: new mongoose.Types.ObjectId(),
    guest: new mongoose.Types.ObjectId(),
    checkIn: new Date('2026-05-30T00:00:00.000Z'),
    checkOut: new Date('2026-06-01T00:00:00.000Z'),
    guests: 1,
    nights: 2,
    pricePerNight: 100,
    subtotal: 200,
    cleaningFee: 0,
    serviceFee: 0,
    totalPrice: 200,
    status: 'confirmed',
    paymentStatus: 'paid',
    ...overrides,
  });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Booking.init();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Booking.deleteMany({});
});

describe('automated booking completion service', () => {
  test('completes confirmed paid bookings whose checkout date has passed in UTC', async () => {
    const booking = await createBooking();

    const completedCount = await completeEligibleBookings(referenceNow);
    const updated = await Booking.findById(booking._id);

    expect(completedCount).toBe(1);
    expect(updated.status).toBe('completed');
    expect(updated.paymentStatus).toBe('paid');
  });

  test('leaves future and current UTC checkout dates confirmed', async () => {
    const today = await createBooking({
      checkOut: new Date('2026-06-02T00:00:00.000Z'),
    });
    const future = await createBooking({
      checkOut: new Date('2026-06-03T00:00:00.000Z'),
    });

    expect(await completeEligibleBookings(referenceNow)).toBe(0);
    expect((await Booking.findById(today._id)).status).toBe('confirmed');
    expect((await Booking.findById(future._id)).status).toBe('confirmed');
  });

  test.each([
    ['cancelled booking', { status: 'cancelled' }],
    ['refunded booking', { paymentStatus: 'refunded' }],
    ['unpaid booking', { paymentStatus: 'unpaid' }],
    ['failed payment', { paymentStatus: 'failed' }],
    ['refund pending', { paymentStatus: 'refund_pending' }],
    ['pending booking', { status: 'pending' }],
    ['rejected booking', { status: 'rejected' }],
  ])('does not complete an ineligible %s', async (_label, overrides) => {
    const booking = await createBooking(overrides);

    expect(await completeEligibleBookings(referenceNow)).toBe(0);
    const unchanged = await Booking.findById(booking._id);
    expect(unchanged.status).toBe(overrides.status || 'confirmed');
    expect(unchanged.paymentStatus).toBe(overrides.paymentStatus || 'paid');
  });

  test('repeated execution is idempotent for completed bookings', async () => {
    const booking = await createBooking();

    expect(await completeEligibleBookings(referenceNow)).toBe(1);
    expect(await completeEligibleBookings(referenceNow)).toBe(0);
    expect((await Booking.findById(booking._id)).status).toBe('completed');
  });

  test('concurrent executions transition an eligible booking only once', async () => {
    const booking = await createBooking();

    const results = await Promise.all(
      Array.from({ length: 4 }, () => completeEligibleBookings(referenceNow))
    );

    expect(results.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect((await Booking.findById(booking._id)).status).toBe('completed');
  });
});

describe('booking completion scheduler', () => {
  test('runs repeated scheduled callbacks without overlapping or skipping runs', async () => {
    const jobs = [];
    const scheduleTimeout = (callback, delay) => {
      const job = { callback, delay };
      jobs.push(job);
      return job;
    };
    const runCompletion = jest.fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    const stop = startBookingCompletionScheduler({
      runCompletion,
      intervalMs: BOOKING_COMPLETION_INTERVAL_MS,
      scheduleTimeout,
      clearScheduledTimeout: jest.fn(),
    });

    await jobs[0].callback();
    expect(jobs[1].delay).toBe(BOOKING_COMPLETION_INTERVAL_MS);
    await jobs[1].callback();

    expect(runCompletion).toHaveBeenCalledTimes(2);
    expect(jobs).toHaveLength(3);
    expect(jobs[2].delay).toBe(BOOKING_COMPLETION_INTERVAL_MS);
    await stop();
  });

  test('runs immediately, schedules the next run, and stops its timer and in-flight work', async () => {
    const jobs = [];
    const scheduleTimeout = (callback, delay) => {
      const job = { callback, delay };
      jobs.push(job);
      return job;
    };
    const clearScheduledTimeout = jest.fn();
    let finishRun;
    const runCompletion = jest.fn(
      () => new Promise((resolve) => { finishRun = resolve; })
    );
    const stop = startBookingCompletionScheduler({
      runCompletion,
      intervalMs: BOOKING_COMPLETION_INTERVAL_MS,
      scheduleTimeout,
      clearScheduledTimeout,
    });

    expect(jobs[0].delay).toBe(0);
    const activeRun = jobs[0].callback();
    expect(runCompletion).toHaveBeenCalledTimes(1);

    const stopping = stop();
    finishRun();
    await Promise.all([activeRun, stopping]);

    expect(jobs).toHaveLength(1);
    expect(clearScheduledTimeout).toHaveBeenCalledWith(jobs[0]);
  });

  test('logs scheduler failures safely and continues scheduling later runs', async () => {
    const jobs = [];
    const scheduleTimeout = (callback, delay) => {
      const job = { callback, delay };
      jobs.push(job);
      return job;
    };
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const runCompletion = jest.fn()
      .mockRejectedValueOnce(Object.assign(new Error('database details'), { code: 'DB_ERROR' }))
      .mockResolvedValue(0);
    const stop = startBookingCompletionScheduler({
      runCompletion,
      intervalMs: 1000,
      scheduleTimeout,
      clearScheduledTimeout: jest.fn(),
    });

    try {
      await jobs[0].callback();

      expect(logError).toHaveBeenCalledWith('Booking completion scheduler run failed', {
        name: 'Error',
        code: 'DB_ERROR',
      });
      expect(jobs[1].delay).toBe(1000);
    } finally {
      await stop();
      logError.mockRestore();
    }
  });
});
