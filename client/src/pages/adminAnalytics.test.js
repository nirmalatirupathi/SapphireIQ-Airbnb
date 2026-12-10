import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminAnalyticsParams,
  getAdminAnalyticsTrend,
  getDefaultAnalyticsRange,
} from './adminAnalytics.js';

test('defaults to the most recent 30 UTC calendar days', () => {
  assert.deepEqual(
    getDefaultAnalyticsRange(new Date('2025-03-01T00:15:00.000Z')),
    { from: '2025-01-31', to: '2025-03-01' }
  );
  assert.deepEqual(
    getDefaultAnalyticsRange(new Date('2025-03-01T00:15:00.000-05:00')),
    { from: '2025-01-31', to: '2025-03-01' }
  );
});

test('builds the analytics query from the selected UTC dates and interval', () => {
  assert.deepEqual(
    buildAdminAnalyticsParams({
      from: '2025-02-01',
      to: '2025-02-28',
      interval: 'weekly',
    }),
    {
      from: '2025-02-01',
      to: '2025-02-28',
      interval: 'weekly',
    }
  );
});

test('normalizes trend values for the selected metric', () => {
  assert.deepEqual(
    getAdminAnalyticsTrend([
      { period: '2025-02-01', newBookings: 4 },
      { period: '2025-02-02', newBookings: '2' },
      { period: '2025-02-03', newBookings: null },
    ], 'newBookings'),
    [
      { period: '2025-02-01', value: 4 },
      { period: '2025-02-02', value: 2 },
      { period: '2025-02-03', value: 0 },
    ]
  );
});
