import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECENTLY_VIEWED_STORAGE_KEY,
  readRecentlyViewed,
  recordRecentlyViewed,
} from './recentlyViewed.js';

const createStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
};

test('records only a bounded, de-duplicated listing preview without price data', () => {
  const storage = createStorage();
  for (let index = 1; index <= 8; index += 1) {
    recordRecentlyViewed({
      _id: `listing-${index}`,
      title: `Listing ${index}`,
      pricePerNight: 100 + index,
      city: 'Test City',
    }, storage);
  }

  recordRecentlyViewed({
    _id: 'listing-7',
    title: 'Updated listing 7',
    city: 'New City',
    images: [{ url: 'https://example.test/cover.jpg' }],
  }, storage);

  const recent = readRecentlyViewed(storage);
  assert.equal(recent.length, 6);
  assert.equal(recent[0].id, 'listing-7');
  assert.equal(recent[0].title, 'Updated listing 7');
  assert.equal(recent.some((entry) => Object.hasOwn(entry, 'pricePerNight')), false);
  assert.equal(recent.some((entry) => entry.id === 'listing-1'), false);
  assert.ok(storage.getItem(RECENTLY_VIEWED_STORAGE_KEY));
});
