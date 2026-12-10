import express from 'express';
import {
  register,
  login,
  getProfile,
  updateProfile,
  updateProfileImage,
  changePassword,
  requestHost,
  logout,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';
import { parseSingleImage, validateUploadedImages } from '../middleware/upload.js';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/logout', protect, logout);
router.get('/profile', protect, getProfile);
router.put('/profile', protect, updateProfile);
router.put('/profile/avatar', protect, parseSingleImage('image'), validateUploadedImages('image'), updateProfileImage);
router.put('/password', protect, changePassword);
router.post('/host', protect, requestHost);

export default router;