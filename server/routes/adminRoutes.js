import express from 'express';
import {
  getStats, getAnalytics, getUsers, suspendUser, getAllListings, approveListing,
  getAllBookings, getAllPayments, getAllReviews, manageReview,
} from '../controllers/adminController.js';
import { protect } from '../middleware/auth.js';
import { isAdmin } from '../middleware/role.js';
import {
  validateAdminListQuery,
  validateAdminAnalyticsQuery,
  validateAdminStatsQuery,
} from '../middleware/adminListValidation.js';

const router = express.Router();

router.get('/stats', protect, isAdmin, validateAdminStatsQuery, getStats);
router.get('/analytics', protect, isAdmin, validateAdminAnalyticsQuery, getAnalytics);
router.get('/users', protect, isAdmin, validateAdminListQuery('users'), getUsers);
router.put('/users/:id/suspend', protect, isAdmin, suspendUser);
router.get('/listings', protect, isAdmin, validateAdminListQuery('listings'), getAllListings);
router.put('/listings/:id', protect, isAdmin, approveListing);
router.get('/bookings', protect, isAdmin, validateAdminListQuery('bookings'), getAllBookings);
router.get('/payments', protect, isAdmin, validateAdminListQuery('payments'), getAllPayments);
router.get('/reviews', protect, isAdmin, validateAdminListQuery('reviews'), getAllReviews);
router.put('/reviews/:id', protect, isAdmin, manageReview);

export default router;