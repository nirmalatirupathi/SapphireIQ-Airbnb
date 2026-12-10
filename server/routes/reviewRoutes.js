import express from 'express';
import { createReview, getListingReviews } from '../controllers/reviewController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/listing/:id', getListingReviews);
router.post('/:bookingId', protect, createReview);

export default router;