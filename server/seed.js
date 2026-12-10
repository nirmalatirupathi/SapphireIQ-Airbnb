import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import User from './models/User.js';
import Listing from './models/Listing.js';

dotenv.config();

const seedDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to local MongoDB');

    const hashedPassword = await bcrypt.hash('password123', 10);

    // Create sample host only if it does not already exist
    let host = await User.findOne({ email: 'host@sapphireiqstays.com' });

    if (!host) {
      host = await User.create({
        name: 'Sarah Host',
        email: 'host@sapphireiqstays.com',
        password: hashedPassword,
        role: 'host',
        isHost: true,
      });
    }

    const properties = [
      {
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
        coverImage: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80',
        images: [{ url: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80', publicId: 'sample1', alt: 'Living room' }],
      },
      {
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
        amenities: ['Wi-Fi', 'Kitchen', 'Pool', 'Air conditioning', 'Parking'],
        coverImage: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80',
        images: [{ url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800&q=80', publicId: 'sample3', alt: 'Villa exterior' }],
      },
      {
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
        coverImage: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80',
        images: [{ url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80', publicId: 'sample5', alt: 'Cabin exterior' }],
      },
    ];

    for (const property of properties) {
      await Listing.findOneAndUpdate(
        { title: property.title, host: host._id },
        {
          $setOnInsert: {
            ...property,
            host: host._id,
            isAvailable: true,
            isApproved: true,
            isSuspended: false,
            averageRating: 0,
            reviewCount: 0,
            totalBookings: 0,
            cancellationPolicy: 'moderate',
            checkInTime: '15:00',
            checkOutTime: '11:00',
          },
        },
        { upsert: true, new: true }
      );
    }

    console.log('Three sample properties are ready.');
    console.log('Your existing guest accounts and bookings were not deleted.');
  } catch (error) {
    console.error('Seed error:', error.message);
  } finally {
    await mongoose.disconnect();
  }
};

seedDatabase();