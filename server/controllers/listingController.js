import mongoose from 'mongoose';
import { asyncHandler } from '../middleware/errorHandler.js';
import Listing from '../models/Listing.js';
import Review from '../models/Review.js';
import AdminAuditLog from '../models/AdminAuditLog.js';
import { deleteCloudinaryImage, uploadImage } from '../utils/cloudinaryImages.js';
import { enqueueFailed } from '../services/cloudinaryCleanupQueue.js';

const cleanupUploadedImages = async (uploadedImages) => {
  const results = await Promise.allSettled(
    uploadedImages.map((image) => deleteCloudinaryImage(image.public_id))
  );
  const failedPublicIds = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failedPublicIds.push(uploadedImages[index]?.public_id);
    }
  });
  if (failedPublicIds.length > 0) {
    console.error('Cloudinary cleanup failed for newly uploaded listing images');
    for (const publicId of failedPublicIds) {
      await enqueueFailed(publicId, 'listing-upload-rollback');
    }
  }
};

const deleteStoredImages = async (images) => {
  const publicIds = [...new Set(images.map((image) => image.publicId).filter(Boolean))];
  const results = await Promise.allSettled(
    publicIds.map((publicId) => deleteCloudinaryImage(publicId))
  );
  const failedPublicIds = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failedPublicIds.push(publicIds[index]);
    }
  });
  const succeeded = failedPublicIds.length === 0;
  if (!succeeded) {
    console.error('Cloudinary cleanup failed for removed listing images');
  }
  return { succeeded, failedPublicIds };
};

const createListing = asyncHandler(async (req, res) => {
  const {
    title, description, propertyType, address, city, state, country, zipCode,
    pricePerNight, cleaningFee, serviceFee, capacity, bedrooms, bathrooms,
    amenities, cancellationPolicy, checkInTime, checkOutTime, lat, lng,
  } = req.body;

  const files = req.files;

  const uploadResults = [];
  try {
    for (const file of files) {
      uploadResults.push(await uploadImage(file, 'sapphireiq/listings'));
    }
  } catch {
    await cleanupUploadedImages(uploadResults);
    return res.status(502).json({
      success: false,
      message: 'Unable to upload listing images',
    });
  }

  const images = uploadResults.map((r, i) => ({
    url: r.secure_url,
    publicId: r.public_id,
    alt: i === 0 ? 'Cover image' : `Image ${i + 1}`,
  }));

  const location = lat !== undefined && lng !== undefined
    ? { type: 'Point', coordinates: [lng, lat] }
    : undefined;

  let listing;
  try {
    listing = await Listing.create({
      host: req.user._id,
      title,
      description,
      propertyType,
      address,
      city,
      state,
      country,
      zipCode,
      pricePerNight,
      currency: req.body.currency || 'usd',
      cleaningFee,
      serviceFee,
      capacity,
      bedrooms,
      bathrooms,
      amenities,
      images,
      coverImage: images[0].url,
      location,
      cancellationPolicy,
      checkInTime,
      checkOutTime,
    });
  } catch {
    await cleanupUploadedImages(uploadResults);
    return res.status(500).json({
      success: false,
      message: 'Unable to save listing',
    });
  }

  res.status(201).json(listing);
});

const getListings = asyncHandler(async (req, res) => {
  const {
    city, propertyType, minPrice, maxPrice, guests, bedrooms, bathrooms,
    amenities, minRating,
  } = req.query;
  const { page, limit, skip } = req.listingPagination;

  const query = {
    isApproved: true,
    isAvailable: true,
    isSuspended: { $ne: true },
  };
  if (req.listingGeoSearch) {
    const { latitude, longitude, radiusKm } = req.listingGeoSearch;
    query.location = {
      $geoWithin: {
        $centerSphere: [[longitude, latitude], radiusKm / 6378.1],
      },
    };
  }
  if (req.listingCurrency === 'usd') {
    query.$and = [{
      $or: [{ currency: 'usd' }, { currency: { $exists: false } }],
    }];
  } else if (req.listingCurrency) {
    query.currency = req.listingCurrency;
  }
  if (city) query.city = new RegExp(city, 'i');
  if (propertyType) query.propertyType = propertyType;
  if (minPrice || maxPrice) {
    query.pricePerNight = {};
    if (minPrice) query.pricePerNight.$gte = parseFloat(minPrice);
    if (maxPrice) query.pricePerNight.$lte = parseFloat(maxPrice);
  }
  if (guests) query.capacity = { $gte: parseInt(guests, 10) };
  if (bedrooms) query.bedrooms = { $gte: parseInt(bedrooms, 10) };
  if (bathrooms) query.bathrooms = { $gte: parseInt(bathrooms, 10) };
  if (amenities) {
    const ams = Array.isArray(amenities) ? amenities : [amenities];
    query.amenities = { $all: ams };
  }
  if (minRating) query.averageRating = { $gte: parseFloat(minRating) };

  const sortOptions = {
    newest: { createdAt: -1, _id: -1 },
    price_asc: { pricePerNight: 1, _id: 1 },
    price_desc: { pricePerNight: -1, _id: 1 },
    rating_desc: { averageRating: -1, _id: 1 },
  };

  const [listings, total] = await Promise.all([
    Listing.find(query)
      .sort(sortOptions[req.listingSort])
      .skip(skip)
      .limit(limit)
      .populate('host', 'name avatar'),
    Listing.countDocuments(query),
  ]);
  const totalPages = Math.ceil(total / limit);

  res.json({
    listings,
    page,
    pages: totalPages,
    total,
    limit,
    currentPage: page,
    totalPages,
    resultCount: listings.length,
  });
});

const getListingById = asyncHandler(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ message: 'Invalid listing ID' });
  }
  const listing = await Listing.findById(req.params.id).populate('host', 'name avatar phone bio');
  if (!listing) {
    return res.status(404).json({ message: 'Listing not found' });
  }
  const hostId = listing.host?._id || listing.host;
  const isOwnerHost =
    req.user?.role === 'host' &&
    hostId?.toString() === req.user._id.toString();
  const isAdmin = req.user?.role === 'admin';
  const isPubliclyVisible =
    listing.isApproved === true &&
    listing.isAvailable === true &&
    listing.isSuspended !== true;
  if (!isPubliclyVisible && !isOwnerHost && !isAdmin) {
    return res.status(404).json({ message: 'Listing not found' });
  }
  const reviews = await Review.find({ listing: listing._id, isApproved: true })
    .populate('guest', 'name avatar')
    .sort('-createdAt');
  res.json({ listing, reviews });
});

const updateListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  if (listing.host.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Not authorized to edit this listing' });
  }

  const currentImages = listing.images || [];
  let retainedImages = currentImages;
  let removedImages = [];
  if (req.body.retainedImageIds !== undefined) {
    const retainedIds = new Set(req.body.retainedImageIds);
    const storedIds = new Set(
      currentImages.map((image) => image.publicId).filter(Boolean)
    );
    if ([...retainedIds].some((publicId) => !storedIds.has(publicId))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid listing image selection',
      });
    }
    retainedImages = currentImages.filter(
      (image) => !image.publicId || retainedIds.has(image.publicId)
    );
    removedImages = currentImages.filter(
      (image) => image.publicId && !retainedIds.has(image.publicId)
    );
  }

  const newFiles = req.files || [];
  const finalImageCount = retainedImages.length + newFiles.length;
  if (finalImageCount > 10) {
    return res.status(400).json({
      success: false,
      message: 'A listing cannot have more than 10 images',
    });
  }

  const uploadedImages = [];
  try {
    for (const file of newFiles) {
      uploadedImages.push(await uploadImage(file, 'sapphireiq/listings'));
    }
  } catch {
    await cleanupUploadedImages(uploadedImages);
    return res.status(502).json({
      success: false,
      message: 'Unable to upload listing images',
    });
  }

  const updatable = [
    'title', 'description', 'propertyType', 'address', 'city', 'state', 'country',
    'zipCode', 'pricePerNight', 'currency', 'cleaningFee', 'serviceFee', 'capacity', 'bedrooms',
    'bathrooms', 'amenities', 'cancellationPolicy', 'checkInTime', 'checkOutTime',
    'isAvailable',
  ];
  updatable.forEach((field) => {
    if (req.body[field] !== undefined) {
      listing[field] = req.body[field];
    }
  });
  if (req.body.lat !== undefined && req.body.lng !== undefined) {
    listing.location = {
      type: 'Point',
      coordinates: [req.body.lng, req.body.lat],
    };
  }

  listing.images = [
    ...retainedImages,
    ...uploadedImages.map((image, index) => ({
      url: image.secure_url,
      publicId: image.public_id,
      alt: `Image ${retainedImages.length + index + 1}`,
    })),
  ];
  listing.coverImage = listing.images[0]?.url || '';

  try {
    await listing.save();
  } catch {
    await cleanupUploadedImages(uploadedImages);
    return res.status(500).json({
      success: false,
      message: 'Unable to update listing',
    });
  }

  if (removedImages.length > 0) {
    const { succeeded, failedPublicIds } = await deleteStoredImages(removedImages);
    if (!succeeded) {
      res.setHeader('X-Cloudinary-Cleanup-Pending', 'true');
      for (const publicId of failedPublicIds) {
        await enqueueFailed(publicId, 'listing-post-commit');
      }
    }
  }

  res.json(listing);
});

const deleteListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  if (listing.host.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Not authorized' });
  }
  const images = listing.images || [];
  try {
    await listing.deleteOne();
  } catch {
    return res.status(500).json({
      success: false,
      message: 'Unable to delete listing',
    });
  }
  if (images.length > 0) {
    const { succeeded, failedPublicIds } = await deleteStoredImages(images);
    if (!succeeded) {
      res.setHeader('X-Cloudinary-Cleanup-Pending', 'true');
      for (const publicId of failedPublicIds) {
        await enqueueFailed(publicId, 'listing-post-commit');
      }
    }
  }
  res.json({ message: 'Listing removed' });
});

const getHostListings = asyncHandler(async (req, res) => {
  const listings = await Listing.find({ host: req.user._id }).sort('-createdAt');
  const moderationRecords = listings.length
    ? await AdminAuditLog.aggregate([
      {
        $match: {
          entityType: 'listing',
          entityId: { $in: listings.map((listing) => listing._id) },
        },
      },
      { $sort: { timestamp: -1, _id: -1 } },
      {
        $group: {
          _id: '$entityId',
          action: { $first: '$action' },
          reason: { $first: '$reason' },
          timestamp: { $first: '$timestamp' },
        },
      },
    ])
    : [];
  const moderationByListing = new Map(
    moderationRecords.map((record) => [record._id.toString(), {
      action: record.action,
      reason: record.reason,
      timestamp: record.timestamp,
    }])
  );
  res.json(listings.map((listing) => ({
    ...listing.toObject(),
    moderation: moderationByListing.get(listing._id.toString()) || null,
  })));
});

export { createListing, getListings, getListingById, updateListing, deleteListing, getHostListings };