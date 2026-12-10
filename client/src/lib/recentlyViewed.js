export const RECENTLY_VIEWED_STORAGE_KEY = 'sapphireiq_recently_viewed_v1';
const MAX_RECENTLY_VIEWED = 6;

const isValidRecentListing = (listing) =>
  listing &&
  typeof listing.id === 'string' &&
  typeof listing.title === 'string' &&
  listing.title.length > 0;

export const readRecentlyViewed = (storage) => {
  try {
    const saved = JSON.parse(storage.getItem(RECENTLY_VIEWED_STORAGE_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter(isValidRecentListing).slice(0, MAX_RECENTLY_VIEWED)
      : [];
  } catch {
    return [];
  }
};

export const recordRecentlyViewed = (listing, storage) => {
  if (!listing?._id || !listing.title) return false;
  const recent = readRecentlyViewed(storage).filter((entry) => entry.id !== String(listing._id));
  const entry = {
    id: String(listing._id),
    title: String(listing.title).slice(0, 200),
    city: String(listing.city || '').slice(0, 100),
    country: String(listing.country || '').slice(0, 100),
    image: String(listing.coverImage || listing.images?.[0]?.url || '').slice(0, 1000),
  };
  try {
    storage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify([entry, ...recent].slice(0, MAX_RECENTLY_VIEWED)));
    return true;
  } catch {
    return false;
  }
};
