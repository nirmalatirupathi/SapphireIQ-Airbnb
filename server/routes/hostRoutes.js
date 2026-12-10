import express from 'express';
import { getReservations, respondToReservation, getEarnings } from '../controllers/hostController.js';
import { protect } from '../middleware/auth.js';
import { isHost } from '../middleware/role.js';

const router = express.Router();

router.get('/reservations', protect, isHost, getReservations);
router.put('/reservations/:id', protect, isHost, respondToReservation);
router.get('/earnings', protect, isHost, getEarnings);

export default router;