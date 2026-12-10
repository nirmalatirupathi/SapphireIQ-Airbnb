const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const parseUtcDate = (value) => {
  if (typeof value !== 'string' || !DATE_ONLY_PATTERN.test(value)) {
    return null;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
};

export const validateBookingDateRange = (checkIn, checkOut, now = new Date()) => {
  const checkInDate = parseUtcDate(checkIn);
  const checkOutDate = parseUtcDate(checkOut);

  if (!checkInDate || !checkOutDate) {
    return {
      error: 'Check-in and check-out must be valid dates in YYYY-MM-DD format',
    };
  }

  const todayUtc = new Date(0);
  todayUtc.setUTCHours(0, 0, 0, 0);
  todayUtc.setUTCFullYear(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  if (checkInDate < todayUtc) {
    return { error: 'Check-in cannot be in the past' };
  }

  if (checkInDate >= checkOutDate) {
    return { error: 'Check-out must be after check-in' };
  }

  return {
    checkInDate,
    checkOutDate,
    nights: (checkOutDate.getTime() - checkInDate.getTime()) / DAY_IN_MILLISECONDS,
  };
};

export const parseGuestCount = (value) => {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && !/^\d+$/.test(value.trim()))
  ) {
    return null;
  }

  const guestCount = Number(value);
  return Number.isSafeInteger(guestCount) && guestCount >= 1 ? guestCount : null;
};

export const getUtcNights = (checkInDate, nights) =>
  Array.from(
    { length: nights },
    (_, index) => new Date(checkInDate.getTime() + index * DAY_IN_MILLISECONDS)
  );
