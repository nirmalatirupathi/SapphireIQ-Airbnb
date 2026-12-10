import { asyncHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Booking from '../models/Booking.js';
import Wishlist from '../models/Wishlist.js';

const toggleWishlist = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  const existing = await Wishlist.findOne({ user: req.user._id, listing: listingId });
  if (existing) {
    await existing.deleteOne();
    await User.findByIdAndUpdate(req.user._id, { $pull: { wishlist: listingId } });
    return res.json({ message: 'Removed from wishlist', inWishlist: false });
  }
  await Wishlist.create({ user: req.user._id, listing: listingId });
  await User.findByIdAndUpdate(req.user._id, { $addToSet: { wishlist: listingId } });
  res.json({ message: 'Added to wishlist', inWishlist: true });
});

const getWishlist = asyncHandler(async (req, res) => {
  const wishlist = await Wishlist.find({ user: req.user._id })
    .populate('listing')
    .sort('-createdAt');
  res.json(wishlist);
});

const checkWishlist = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  const item = await Wishlist.findOne({ user: req.user._id, listing: listingId });
  res.json({ inWishlist: !!item });
});

const getStats = asyncHandler(async (req, res) => {
  const totalBookings = await Booking.countDocuments({ guest: req.user._id });
  const totalWishlist = await Wishlist.countDocuments({ user: req.user._id });
  res.json({ totalBookings, totalWishlist });
});

export { toggleWishlist, getWishlist, checkWishlist, getStats };