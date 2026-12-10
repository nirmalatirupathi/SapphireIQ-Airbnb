import { asyncHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import { generateToken } from '../middleware/auth.js';
import { deleteCloudinaryImage, uploadImage } from '../utils/cloudinaryImages.js';
import { enqueueFailed } from '../services/cloudinaryCleanupQueue.js';

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const MIN_PASSWORD_LENGTH = 8;

const register = asyncHandler(async (req, res) => {
  const { name, password, role } = req.body || {};
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  if (typeof name !== 'string' || !name.trim() || !email || !password) {
    return res.status(400).json({ message: 'Please enter all fields' });
  }

  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ message: 'Please enter a valid email address' });
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
  }
  if (role !== undefined && !['guest', 'host'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role' });
  }

  const userExists = await User.findOne({ email });
  if (userExists) {
    return res.status(409).json({ message: 'An account with this email already exists' });
  }

  const userRole = role || 'guest';

  let user;
  try {
    user = await User.create({
      name: name.trim(),
      email,
      password,
      role: userRole,
      isHost: userRole === 'host',
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    throw error;
  }

  const token = generateToken(user._id, user.tokenVersion);

  res.status(201).json({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isHost: user.isHost,
    token,
  });
});

const login = asyncHandler(async (req, res) => {
  const { password } = req.body || {};
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  if (!email || !password || !EMAIL_PATTERN.test(email) || typeof password !== 'string') {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  const user = await User.findOne({ email }).select('+password');
  if (
    !user ||
    user.isSuspended ||
    user.isActive === false ||
    !(await user.matchPassword(password))
  ) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  const token = generateToken(user._id, user.tokenVersion);

  res.json({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isHost: user.isHost,
    token,
  });
});

const getProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  res.json(user.toSafeObject());
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  const { name, email, phone, address, city, country, bio, dateOfBirth } = req.body;

  if (name) user.name = name;
  if (email !== undefined) {
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
      return res.status(400).json({ message: 'Please enter a valid email address' });
    }
    user.email = email.trim().toLowerCase();
  }
  if (phone !== undefined) user.phone = phone;
  if (address !== undefined) user.address = address;
  if (city !== undefined) user.city = city;
  if (country !== undefined) user.country = country;
  if (bio !== undefined) user.bio = bio;
  if (dateOfBirth !== undefined) user.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;

  await user.save();
  res.json(user.toSafeObject());
});

const updateProfileImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: 'A profile image is required',
    });
  }

  const user = await User.findById(req.user._id).select('+avatarPublicId');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  let uploadedImage;
  try {
    uploadedImage = await uploadImage(req.file, 'sapphireiq/profiles');
  } catch {
    return res.status(502).json({
      success: false,
      message: 'Unable to upload profile image',
    });
  }

  const previousPublicId = user.avatarPublicId;
  user.avatar = uploadedImage.secure_url;
  user.avatarPublicId = uploadedImage.public_id;
  try {
    await user.save();
  } catch {
    try {
      await deleteCloudinaryImage(uploadedImage.public_id);
    } catch {
      console.error('Cloudinary cleanup failed for an unsaved profile image');
      await enqueueFailed(uploadedImage.public_id, 'profile-upload-rollback');
    }
    return res.status(500).json({
      success: false,
      message: 'Unable to save profile image',
    });
  }

  if (previousPublicId) {
    try {
      await deleteCloudinaryImage(previousPublicId);
    } catch {
      console.error('Cloudinary cleanup failed for a replaced profile image');
      res.setHeader('X-Cloudinary-Cleanup-Pending', 'true');
      await enqueueFailed(previousPublicId, 'profile-post-commit');
    }
  }

  res.json(user.toSafeObject());
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
      newPassword.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters` });
  }
  const user = await User.findById(req.user._id).select('+password');
  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }
  if (!(await user.matchPassword(currentPassword))) {
    return res.status(400).json({ message: 'Current password is incorrect' });
  }
  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  res.json({ message: 'Password updated. Please log in again.' });
});

const requestHost = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (user.role === 'host') {
    return res.status(400).json({ message: 'Already a host' });
  }
  user.role = 'host';
  user.isHost = true;
  await user.save();
  res.json({ message: 'Host account activated', role: user.role, isHost: user.isHost });
});

const logout = asyncHandler(async (req, res) => {
  req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
  await req.user.save();
  res.json({ message: 'Logged out; all active sessions have been invalidated' });
});

export {
  register,
  login,
  getProfile,
  updateProfile,
  updateProfileImage,
  changePassword,
  requestHost,
  logout,
};