import express from 'express';
import { createListing, getListings, getListingById, updateListing, deleteListing, getHostListings } from '../controllers/listingController.js';
import { protect, optionalProtect } from '../middleware/auth.js';
import { isHost, authorize } from '../middleware/role.js';
import { parseImageArray, validateUploadedImages } from '../middleware/upload.js';
import {
  validateListingCreate,
  validateListingSearch,
  validateListingUpdate,
} from '../middleware/listingValidation.js';

const router = express.Router();

router.get('/', validateListingSearch, getListings);
router.get('/host', protect, isHost, getHostListings);
router.post('/', protect, isHost, parseImageArray('images', 10), validateUploadedImages('images'), validateListingCreate, createListing);
router.get('/:id', optionalProtect, getListingById);
router.put('/:id', protect, isHost, parseImageArray('images', 10), validateUploadedImages('images'), validateListingUpdate, updateListing);
router.delete('/:id', protect, isHost, deleteListing);

export default router;