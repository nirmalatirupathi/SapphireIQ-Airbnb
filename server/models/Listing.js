import mongoose from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../utils/money.js';

const locationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: {
      type: [Number],
      required: true,
      default: undefined,
      validate: {
        validator: (coordinates) =>
          Array.isArray(coordinates) &&
          coordinates.length === 2 &&
          Number.isFinite(coordinates[0]) &&
          Number.isFinite(coordinates[1]) &&
          coordinates[0] >= -180 &&
          coordinates[0] <= 180 &&
          coordinates[1] >= -90 &&
          coordinates[1] <= 90,
        message: 'Location must contain valid [longitude, latitude] coordinates',
      },
    },
  },
  { _id: false }
);

const listingSchema = new mongoose.Schema(
  {
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: [true, 'Title is required'], trim: true, maxLength: 200 },
    description: { type: String, required: [true, 'Description is required'], maxLength: 3000 },
    propertyType: {
      type: String,
      required: true,
      enum: ['apartment', 'house', 'villa', 'cabin', 'cottage', 'studio', 'bungalow', 'other'],
      default: 'apartment',
    },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, default: '', trim: true },
    country: { type: String, required: true, trim: true },
    zipCode: { type: String, default: '', trim: true },
    location: { type: locationSchema, default: undefined },
    pricePerNight: { type: Number, required: true, min: 0 },
    currency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: 'usd',
      lowercase: true,
    },
    cleaningFee: { type: Number, default: 0, min: 0 },
    serviceFee: { type: Number, default: 0, min: 0 },
    capacity: { type: Number, required: true, min: 1, max: 20 },
    bedrooms: { type: Number, required: true, min: 0, max: 20 },
    bathrooms: { type: Number, required: true, min: 0, max: 20 },
    amenities: [{ type: String, trim: true }],
    images: [{ url: String, publicId: String, alt: String }],
    coverImage: { type: String, default: '' },
    isAvailable: { type: Boolean, default: true },
    isApproved: { type: Boolean, default: false },
    isSuspended: { type: Boolean, default: false },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    ratingRevision: { type: Number, select: false },
    totalBookings: { type: Number, default: 0 },
    cancellationPolicy: {
      type: String,
      enum: ['flexible', 'moderate', 'strict'],
      default: 'moderate',
    },
    checkInTime: { type: String, default: '15:00' },
    checkOutTime: { type: String, default: '11:00' },
  },
  { timestamps: true }
);

listingSchema.index({ host: 1 });
listingSchema.index({ isApproved: 1, isAvailable: 1 });
listingSchema.index({ city: 1, country: 1 });
listingSchema.index({ propertyType: 1 });
listingSchema.index({ pricePerNight: 1 });
listingSchema.index({ averageRating: -1 });
listingSchema.index({ createdAt: -1 });
listingSchema.index({ location: '2dsphere' });

export default mongoose.model('Listing', listingSchema);