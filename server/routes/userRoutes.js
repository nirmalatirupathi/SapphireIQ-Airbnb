import express from 'express';
import { toggleWishlist, getWishlist, checkWishlist, getStats } from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/stats', protect, getStats);
router.get('/wishlist', protect, getWishlist);
router.get('/wishlist/check/:listingId', protect, checkWishlist);
router.post('/wishlist/:listingId', protect, toggleWishlist);

export default router;