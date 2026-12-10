import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import User from './models/User.js';
import Listing from './models/Listing.js';
import Booking from './models/Booking.js';
import Review from './models/Review.js';

dotenv.config();

const seedDatabase = async () => {
  try {
    const uri = process.env.MONGODB_URI;
    if (!uri || uri.includes('placeholder')) {
      console.log('Skipping seed: MONGODB_URI not configured');
      process.exit(0);
    }

    await mongoose.connect(uri);
    console.log('Connected to MongoDB for seeding');

    await User.deleteMany({});
    await Listing.deleteMany({});
    await Booking.deleteMany({});
    await Review.deleteMany({});
    console.log('Cleared existing data');

    const hashedPassword = await bcrypt.hash('password123', 10);

    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@sapphireiqstays.com',
      password: hashedPassword,
      role: 'admin',
      isHost: false,
    });

    const host = await User.create({
      name: 'Sarah Host',
      email: 'host@sapphireiqstays.com',
      password: hashedPassword,
      role: 'host',
      isHost: true,
    });

    const guest = await User.create({
      name: 'Guest User',
      email: 'guest@sapphireiqstays.com',
      password: hashedPassword,
      role: 'guest',
      isHost: false,
    });
    console.log('Created users:', admin.email, host.email, guest.email);

    const listing1 = await Listing.create({
      host: host._id,
      title: 'Modern Sapphire Apartment in City Center',
      description: 'A stunning modern apartment with panoramic city views.',
      propertyType: 'apartment',
      address: '123 Sapphire Avenue',
      city: 'New York',
      state: 'NY',
      country: 'USA',
      zipCode: '10001',
      pricePerNight: 180,
      cleaningFee: 50,
      serviceFee: 30,
      capacity: 4,
      bedrooms: 2,
      bathrooms: 2,
      amenities: ['Wi-Fi', 'Kitchen', 'Air conditioning', 'Parking'],
      images: [
        { url: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80', publicId: 'sample1', alt: 'Living room' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80',
      isAvailable: true,
      isApproved: true,
      isSuspended: false,
      averageRating: 4.8,
      reviewCount: 12,
      totalBookings: 15,
      cancellationPolicy: 'moderate',
      checkInTime: '15:00',
      checkOutTime: '11:00',
    });

    const listing2 = await Listing.create({
      host: host._id,
      title: 'Luxury Villa with Ocean View',
      description: 'Experience luxury in this beautiful oceanfront villa.',
      propertyType: 'villa',
      address: '456 Coastal Drive',
      city: 'Malibu',
      state: 'CA',
      country: 'USA',
      zipCode: '90265',
      pricePerNight: 450,
      cleaningFee: 100,
      serviceFee: 60,
      capacity: 8,
      bedrooms: 4,
      bathrooms: 3,
      amenities: ['Wi-Fi', 'Kitchen', 'Pool', 'Air conditioning', 'Parking', 'Pet friendly'],
      images: [
        { url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80', publicId: 'sample3', alt: 'Villa exterior' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80',
      isAvailable: true,
      isApproved: true,
      isSuspended: false,
      averageRating: 4.9,
      reviewCount: 8,
      totalBookings: 22,
      cancellationPolicy: 'strict',
      checkInTime: '16:00',
      checkOutTime: '10:00',
    });

    const listing3 = await Listing.create({
      host: host._id,
      title: 'Cozy Mountain Cabin Retreat',
      description: 'Escape to this charming cabin nestled in the mountains.',
      propertyType: 'cabin',
      address: '787 Pine Trail',
      city: 'Aspen',
      state: 'CO',
      country: 'USA',
      zipCode: '81611',
      pricePerNight: 220,
      cleaningFee: 60,
      serviceFee: 35,
      capacity: 6,
      bedrooms: 3,
      bathrooms: 2,
      amenities: ['Wi-Fi', 'Kitchen', 'Fireplace', 'Hot tub', 'Parking'],
      images: [
        { url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80', publicId: 'sample5', alt: 'Cabin exterior' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80',
      isAvailable: true,
      isApproved: false,
      isSuspended: false,
      averageRating: 0,
      reviewCount: 0,
      totalBookings: 0,
      cancellationPolicy: 'flexible',
      checkInTime: '15:00',
      checkOutTime: '11:00',
    });

    console.log('Created listings');

    const guest = await User.create({
      name: 'John Guest',
      email: 'guest@sapphireiqstays.com',
      password: hashedPassword,
      role: 'guest',
      isHost: false,
    });

    console.log('Created users:', admin.email, host.email, guest.email);

    const listing1 = await Listing.create({
      host: host._id,
      title: 'Modern Sapphire Apartment in City Center',
      description: 'A stunning modern apartment with panoramic city views.',
      propertyType: 'apartment',
      address: '123 Sapphire Avenue',
      city: 'New York',
      state: 'NY',
      country: 'USA',
      zipCode: '10001',
      pricePerNight: 180,
      cleaningFee: 50,
      serviceFee: 30,
      capacity: 4,
      bedrooms: 2,
      bathrooms: 2,
      amenities: ['Wi-Fi', 'Kitchen', 'Air conditioning', 'Parking'],
      images: [
        { url: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80', publicId: 'sample1', alt: 'Living room' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80',
      isAvailable: true,
      isApproved: true,
      isSuspended: false,
      averageRating: 4.8,
      reviewCount: 12,
      totalBookings: 15,
      cancellationPolicy: 'moderate',
      checkInTime: '15:00',
      checkOutTime: '11:00',
    });

    const listing2 = await Listing.create({
      host: host._id,
      title: 'Luxury Villa with Ocean View',
      description: 'Experience luxury in this beautiful oceanfront villa.',
      propertyType: 'villa',
      address: '456 Coastal Drive',
      city: 'Malibu',
      state: 'CA',
      country: 'USA',
      zipCode: '90265',
      pricePerNight: 450,
      cleaningFee: 100,
      serviceFee: 60,
      capacity: 8,
      bedrooms: 4,
      bathrooms: 3,
      amenities: ['Wi-Fi', 'Kitchen', 'Pool', 'Air conditioning', 'Parking', 'Pet friendly'],
      images: [
        { url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80', publicId: 'sample3', alt: 'Villa exterior' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80',
      isAvailable: true,
      isApproved: true,
      isSuspended: false,
      averageRating: 4.9,
      reviewCount: 8,
      totalBookings: 22,
      cancellationPolicy: 'strict',
      checkInTime: '16:00',
      checkOutTime: '10:00',
    });

    const listing3 = await Listing.create({
      host: host._id,
      title: 'Cozy Mountain Cabin Retreat',
      description: 'Escape to this charming cabin nestled in the mountains.',
      propertyType: 'cabin',
      address: '787 Pine Trail',
      city: 'Aspen',
      state: 'CO',
      country: 'USA',
      zipCode: '81611',
      pricePerNight: 220,
      cleaningFee: 60,
      serviceFee: 35,
      capacity: 6,
      bedrooms: 3,
      bathrooms: 2,
      amenities: ['Wi-Fi', 'Kitchen', 'Fireplace', 'Hot tub', 'Parking'],
      images: [
        { url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80', publicId: 'sample5', alt: 'Cabin exterior' },
      ],
      coverImage: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80',
      isAvailable: true,
      isApproved: false,
      isSuspended: false,
      averageRating: 0,
      reviewCount: 0,
      totalBookings: 0,
      cancellationPolicy: 'flexible',
      checkInTime: '15:00',
      checkOutTime: '11:00',
    });

    console.log('Created listings');

    const booking1 = await Booking.create({
      listing: listing1._id,
      guest: guest._id,
      checkIn: new Date('2026-12-15'),
      checkOut: new Date('2026-12-18'),
      guests: 2,
      nights: 3,
      pricePerNight: listing1.pricePerNight,
      subtotal: listing1.pricePerNight * 3,
      cleaningFee: listing1.cleaningFee,
      serviceFee: listing1.serviceFee,
      totalPrice: listing1.pricePerNight * 3 + listing1.cleaningFee + listing1.serviceFee,
      status: 'confirmed',
      paymentStatus: 'paid',
      stripeSessionId: 'cs_test_1234567890',
      stripePaymentIntentId: 'pi_test_1234567890',
    });

    const review1 = await Review.create({
      listing: listing1._id,
      booking: booking1._id,
      guest: guest._id,
      rating: 5,
      comment: 'Absolutely amazing stay! The apartment was clean, modern, and perfectly located.',
      isReported: false,
      isApproved: true,
    });

    console.log('Created booking and review');

    console.log('\nSeed completed successfully!');
    console.log('Test credentials:');
    console.log('  Admin: admin@sapphireiqstays.com / password123');
    console.log('  Host:  host@sapphireiqstays.com / password123');
    console.log('  Guest: guest@sapphireiqstays.com / password123');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Seed error:', error.message);
    process.exit(1);
  }
};

seedDatabase();