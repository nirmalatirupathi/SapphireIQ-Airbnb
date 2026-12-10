import { completeEligibleBookings } from './bookingCompletionService.js';

export const BOOKING_COMPLETION_INTERVAL_MS = 60 * 1000;

export const startBookingCompletionScheduler = ({
  runCompletion = completeEligibleBookings,
  intervalMs = BOOKING_COMPLETION_INTERVAL_MS,
  scheduleTimeout = setTimeout,
  clearScheduledTimeout = clearTimeout,
} = {}) => {
  let stopped = false;
  let timer;
  let runningPromise;

  const scheduleNext = (delay) => {
    timer = scheduleTimeout(run, delay);
  };

  const run = async () => {
    if (stopped || runningPromise) return runningPromise;

    runningPromise = (async () => {
      try {
        await runCompletion();
      } catch (error) {
        console.error('Booking completion scheduler run failed', {
          name: error?.name || 'Error',
          code: error?.code,
        });
      } finally {
        runningPromise = undefined;
        if (!stopped) scheduleNext(intervalMs);
      }
    })();

    return runningPromise;
  };

  scheduleNext(0);

  return async () => {
    stopped = true;
    if (timer !== undefined) {
      clearScheduledTimeout(timer);
      timer = undefined;
    }
    if (runningPromise) {
      await runningPromise;
    }
  };
};
