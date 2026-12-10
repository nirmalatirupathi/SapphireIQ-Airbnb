import { fromMinorUnits, toMinorUnits } from '../lib/currency.js';

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export const calculateCheckoutPrice = (listing, checkIn, checkOut) => {
  if (!listing || !checkIn || !checkOut) return null;
  const checkInDate = new Date(`${checkIn}T00:00:00.000Z`);
  const checkOutDate = new Date(`${checkOut}T00:00:00.000Z`);
  if (
    !Number.isFinite(checkInDate.getTime()) ||
    !Number.isFinite(checkOutDate.getTime()) ||
    checkOutDate <= checkInDate
  ) {
    return null;
  }

  const nights = (checkOutDate - checkInDate) / DAY_IN_MILLISECONDS;
  if (!Number.isSafeInteger(nights) || nights < 1) return null;
  const currency = listing.currency || 'USD';
  const nightlyMinor = toMinorUnits(listing.pricePerNight, currency);
  const cleaningMinor = toMinorUnits(listing.cleaningFee || 0, currency);
  const serviceMinor = toMinorUnits(listing.serviceFee || 0, currency);
  if (nightlyMinor === null || cleaningMinor === null || serviceMinor === null) return null;

  const subtotalMinor = nightlyMinor * nights;
  const totalMinor = subtotalMinor + cleaningMinor + serviceMinor;
  if (
    !Number.isSafeInteger(subtotalMinor) ||
    !Number.isSafeInteger(totalMinor) ||
    totalMinor <= 0
  ) {
    return null;
  }

  return {
    nights,
    pricePerNight: fromMinorUnits(nightlyMinor, currency),
    subtotal: fromMinorUnits(subtotalMinor, currency),
    cleaningFee: fromMinorUnits(cleaningMinor, currency),
    serviceFee: fromMinorUnits(serviceMinor, currency),
    total: fromMinorUnits(totalMinor, currency),
    totalMinor,
    currency,
  };
};
