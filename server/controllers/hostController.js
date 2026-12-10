import { asyncHandler } from '../middleware/errorHandler.js';
import Listing from '../models/Listing.js';
import Booking from '../models/Booking.js';
import BookingNight from '../models/BookingNight.js';
import Payment from '../models/Payment.js';

const getReservations = asyncHandler(async (req, res) => {
  const bookings = await Booking.find({ listing: { $in: await Listing.find({ host: req.user._id }).distinct('_id') } })
    .populate('listing', 'title images coverImage currency')
    .populate('guest', 'name avatar email')
    .sort('-createdAt');
  res.json(bookings);
});

const respondToReservation = asyncHandler(async (req, res) => {
  const { action } = req.body;
  if (action !== 'accept' && action !== 'reject') {
    return res.status(400).json({ message: 'Action must be accept or reject' });
  }

  const booking = await Booking.findById(req.params.id).populate('listing');
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (booking.listing.host.toString() !== req.user._id.toString()) {
    return res.status(403).json({ message: 'Not authorized' });
  }
  if (booking.status !== 'pending') {
    return res.status(409).json({ message: 'Reservation is no longer pending' });
  }

  if (action === 'reject') {
    await BookingNight.deleteMany({ booking: booking._id });
  }
  if (action === 'accept') booking.status = 'confirmed';
  if (action === 'reject') booking.status = 'rejected';
  booking.hostResponse = action;
  await booking.save();
  res.json({ message: `Reservation ${action}ed`, booking });
});

const getEarnings = asyncHandler(async (req, res) => {
  const listingIds = await Listing.find({ host: req.user._id }).distinct('_id');
  const bookings = await Booking.find({ listing: { $in: listingIds }, paymentStatus: 'paid' })
    .populate('listing', 'title city currency')
    .populate('guest', 'name');
  const totals = new Map();
  const counts = new Map();
  for (const booking of bookings) {
    const currency = booking.currency || 'usd';
    totals.set(currency, (totals.get(currency) || 0) + booking.totalPrice);
    counts.set(currency, (counts.get(currency) || 0) + 1);
  }
  const earningsByCurrency = [...totals.entries()]
    .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
    .map(([currency, total]) => ({ currency, total, count: counts.get(currency) || 0 }));
  const totalEarnings = totals.get('usd') || 0;
  res.json({ totalEarnings, earningsByCurrency, bookingsCount: bookings.length, bookings });
});

export { getReservations, respondToReservation, getEarnings };