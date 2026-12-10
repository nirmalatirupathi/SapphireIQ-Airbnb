import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const cloudinaryUpload = jest.fn();

await jest.unstable_mockModule('../config/cloudinary.js', () => ({
  default: {
    uploader: {
      upload_stream: cloudinaryUpload,
      destroy: jest.fn(),
    },
  },
}));

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Listing } = await import('../models/Listing.js');
const { default: AdminAuditLog } = await import('../models/AdminAuditLog.js');

let mongoServer;
let userSequence = 0;
const validPngBuffer = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const makeUser = async (role = 'host') => {
  userSequence += 1;
  return User.create({
    name: `${role} user`,
    email: `${role}-${userSequence}@example.com`,
    password: 'secure-password',
    role,
    isHost: role === 'host',
  });
};

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const baseListingInput = {
  title: 'Validated Stay',
  description: 'A clean listing used to verify listing input validation.',
  propertyType: 'apartment',
  address: '1 Test Street',
  city: 'Test City',
  country: 'Test Country',
  pricePerNight: '120.50',
  currency: 'USD',
  cleaningFee: '25',
  serviceFee: '15',
  capacity: '4',
  bedrooms: '2',
  bathrooms: '1',
  amenities: '["Wi-Fi","Pool"]',
  cancellationPolicy: 'moderate',
  checkInTime: '15:00',
  checkOutTime: '11:00',
  lat: '0',
  lng: '-73.5',
};

const createListingRequest = (user, overrides = {}, uploadOptions = {}) => {
  const input = { ...baseListingInput, ...overrides };
  let req = request(app)
    .post('/api/listings')
    .set('Authorization', `Bearer ${tokenFor(user)}`);

  Object.entries(input).forEach(([field, value]) => {
    req = req.field(field, value);
  });

  const fileCount = uploadOptions.fileCount ?? 1;
  for (let index = 0; index < fileCount; index += 1) {
    req = req.attach('images', uploadOptions.buffer || validPngBuffer, {
      filename: uploadOptions.filename || `cover-${index}.png`,
      contentType: uploadOptions.contentType || 'image/png',
    });
  }
  return req;
};

const makeStoredListing = (host, overrides = {}) =>
  Listing.create({
    host: host._id,
    title: 'Stored Stay',
    description: 'A stored listing used for update and ownership tests.',
    propertyType: 'apartment',
    address: '2 Test Street',
    city: 'Test City',
    country: 'Test Country',
    pricePerNight: 100,
    capacity: 4,
    bedrooms: 2,
    bathrooms: 1,
    ...overrides,
  });

const makeSearchableListing = (host, overrides = {}) =>
  makeStoredListing(host, {
    isApproved: true,
    isAvailable: true,
    isSuspended: false,
    ...overrides,
  });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Listing.init(), AdminAuditLog.init()]);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  userSequence = 0;
  cloudinaryUpload.mockReset();
  cloudinaryUpload.mockImplementation((options, callback) => ({
    end: () =>
      callback(null, {
        secure_url: 'https://images.example.test/listing.png',
        public_id: 'mock-listing-image',
      }),
  }));
  await Promise.all([Listing.deleteMany({}), User.deleteMany({})]);
});

describe('listing creation validation', () => {
  test('accepts valid multipart input and normalizes form values and coordinates', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host);

    expect(response.status).toBe(201);
    expect(cloudinaryUpload).toHaveBeenCalledTimes(1);
    const listing = await Listing.findById(response.body._id);
    expect(listing.pricePerNight).toBe(120.5);
    expect(listing.currency).toBe('usd');
    expect(listing.capacity).toBe(4);
    expect(listing.amenities).toEqual(['Wi-Fi', 'Pool']);
    expect(listing.location.coordinates).toEqual([-73.5, 0]);
    expect(listing.host.toString()).toBe(host._id.toString());
  });

  test('accepts multiple photos under the images multipart field', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, {}, { fileCount: 2 });

    expect(response.status).toBe(201);
    expect(cloudinaryUpload).toHaveBeenCalledTimes(2);
    expect((await Listing.findById(response.body._id)).images).toHaveLength(2);
  });

  test('requires at least one photo and explains the missing field', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, {}, { fileCount: 0 });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'images',
          message: 'at least one image is required',
        }),
      ])
    );
    expect(cloudinaryUpload).not.toHaveBeenCalled();
    expect(await Listing.countDocuments()).toBe(0);
  });

  test.each([
    ['malformed price', { pricePerNight: 'not-a-number' }],
    ['unsupported listing currency', { currency: 'JPY' }],
    ['price with unsupported precision', { pricePerNight: '12.345' }],
    ['negative fee', { cleaningFee: '-1' }],
    ['capacity outside schema range', { capacity: '21' }],
    ['fractional bedroom count', { bedrooms: '1.5' }],
    ['out-of-range latitude', { lat: '91' }],
    ['latitude below minimum', { lat: '-91' }],
    ['longitude above maximum', { lng: '180.1' }],
    ['longitude below minimum', { lng: '-180.1' }],
    ['unpaired coordinates', { lng: '' }],
    ['malformed amenities JSON', { amenities: '["Wi-Fi"' }],
    ['non-string amenity', { amenities: '[1]' }],
    ['unsupported property type', { propertyType: 'treehouse' }],
    ['unsupported cancellation policy', { cancellationPolicy: 'immediate' }],
    ['invalid check-in time', { checkInTime: '25:00' }],
    ['invalid check-out time', { checkOutTime: '9am' }],
  ])('rejects %s before uploading or saving', async (scenario, overrides) => {
    const host = await makeUser();
    const response = await createListingRequest(host, overrides);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid listing input');
    expect(await Listing.countDocuments()).toBe(0);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('accepts inclusive geographic coordinate boundaries', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, { lat: '-90', lng: '180' });

    expect(response.status).toBe(201);
    const listing = await Listing.findById(response.body._id);
    expect(listing.location.coordinates).toEqual([180, -90]);
  });

  test('rejects missing required fields and unexpected protected fields', async () => {
    const host = await makeUser();
    const missingFieldResponse = await createListingRequest(host, { title: '   ' });
    const protectedFieldResponse = await createListingRequest(host, {
      isApproved: 'true',
      isSuspended: 'true',
      averageRating: '4.5',
      reviewCount: '3',
      totalBookings: '5',
      coverImage: 'https://images.example.test/protected.png',
      images: '[]',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      host: '64b000000000000000000001',
    });

    expect(missingFieldResponse.status).toBe(400);
    expect(missingFieldResponse.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'title' })])
    );
    expect(protectedFieldResponse.status).toBe(400);
    expect(protectedFieldResponse.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'isApproved' }),
        expect.objectContaining({ field: 'isSuspended' }),
        expect.objectContaining({ field: 'averageRating' }),
        expect.objectContaining({ field: 'reviewCount' }),
        expect.objectContaining({ field: 'totalBookings' }),
        expect.objectContaining({ field: 'coverImage' }),
        expect.objectContaining({ field: 'images' }),
        expect.objectContaining({ field: 'createdAt' }),
        expect.objectContaining({ field: 'updatedAt' }),
        expect.objectContaining({ field: 'host' }),
      ])
    );
    expect(await Listing.countDocuments()).toBe(0);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('rejects unsupported image MIME types with a safe validation response', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, {}, {
      filename: 'document.txt',
      contentType: 'text/plain',
    });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid image upload');
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'images',
          message: 'Only JPEG, PNG, and WebP image files are allowed',
        }),
      ])
    );
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('rejects image files larger than the upload limit', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, {}, {
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'images',
          message: 'each file must be 10 MB or smaller',
        }),
      ])
    );
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('rejects more than ten listing images', async () => {
    const host = await makeUser();
    const response = await createListingRequest(host, {}, { fileCount: 11 });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'images' })])
    );
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });
});

describe('listing update validation and authorization', () => {
  test.each([
    ['creation', 'post', '/api/listings'],
    ['updates', 'put', '/api/listings/64b000000000000000000001'],
  ])('rejects anonymous listing %s requests', async (_operation, method, path) => {
    const response = await request(app)[method](path).send({ title: 'Unauthenticated' });

    expect(response.status).toBe(401);
  });

  test.each([
    ['creation', 'post', '/api/listings'],
    ['updates', 'put', '/api/listings/64b000000000000000000001'],
  ])('rejects guest listing %s requests', async (_operation, method, path) => {
    const guest = await makeUser('guest');
    const response = await request(app)
      [method](path)
      .set('Authorization', `Bearer ${tokenFor(guest)}`)
      .send({ title: 'Guest attempt' });

    expect(response.status).toBe(403);
  });

  test('accepts valid partial updates, including zero-valued coordinates', async () => {
    const host = await makeUser();
    const listing = await makeStoredListing(host);
    const response = await request(app)
      .put(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({
        title: 'Updated Stay',
        amenities: '["Kitchen"]',
        lat: '0',
        lng: '0',
      });

    expect(response.status).toBe(200);
    const updated = await Listing.findById(listing._id);
    expect(updated.title).toBe('Updated Stay');
    expect(updated.amenities).toEqual(['Kitchen']);
    expect(updated.location.coordinates).toEqual([0, 0]);
  });

  test('rejects malformed, unexpected, and protected update fields without saving', async () => {
    const host = await makeUser();
    const listing = await makeStoredListing(host);
    const response = await request(app)
      .put(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({
        pricePerNight: 'NaN',
        title: '   ',
        isApproved: true,
        host: '64b000000000000000000001',
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid listing input');
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'pricePerNight' }),
        expect.objectContaining({ field: 'title' }),
        expect.objectContaining({ field: 'isApproved' }),
        expect.objectContaining({ field: 'host' }),
      ])
    );
    const unchanged = await Listing.findById(listing._id);
    expect(unchanged.pricePerNight).toBe(100);
    expect(unchanged.isApproved).toBe(false);
    expect(unchanged.host.toString()).toBe(host._id.toString());
  });

  test('prevents a host from updating or deleting another host listing', async () => {
    const owner = await makeUser('host');
    const otherHost = await makeUser('host');
    const listing = await makeStoredListing(owner);
    const token = tokenFor(otherHost);

    const updateResponse = await request(app)
      .put(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Unauthorized update' });
    const deleteResponse = await request(app)
      .delete(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(updateResponse.status).toBe(403);
    expect(deleteResponse.status).toBe(403);
    expect((await Listing.findById(listing._id)).title).toBe('Stored Stay');
  });

  test('allows a host to delete their own listing', async () => {
    const host = await makeUser('host');
    const listing = await makeStoredListing(host);
    const response = await request(app)
      .delete(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`);

    expect(response.status).toBe(200);
    expect(await Listing.findById(listing._id)).toBeNull();
  });

  test('preserves admin permission to update and delete listings', async () => {
    const owner = await makeUser('host');
    const admin = await makeUser('admin');
    const listing = await makeStoredListing(owner);

    const updateResponse = await request(app)
      .put(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ title: 'Admin updated stay' });
    const deleteResponse = await request(app)
      .delete(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);

    expect(updateResponse.status).toBe(200);
    expect(deleteResponse.status).toBe(200);
    expect(await Listing.findById(listing._id)).toBeNull();
  });
});

describe('listing geospatial search', () => {
  test('creates a 2dsphere index for listing locations', async () => {
    const indexes = await Listing.collection.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { location: '2dsphere' } }),
      ])
    );
  });

  test.each([
    [{ lat: '91', lng: '0' }],
    [{ lat: '40', lng: '-181' }],
    [{ lat: '40' }],
    [{ lat: '40', lng: '-73', radiusKm: '0' }],
    [{ lat: '40', lng: '-73', radiusKm: '500.1' }],
    [{ lat: 'north', lng: '-73' }],
    [{ lat: '40', lng: '-73', radiusKm: 'many' }],
  ])('rejects invalid geospatial search parameters %#', async (params) => {
    const response = await request(app).get('/api/listings').query(params);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid listing search');
  });

  test('returns only listings within the configured radius and excludes listings without coordinates', async () => {
    const host = await makeUser();
    const nearby = await makeSearchableListing(host, {
      title: 'Nearby stay',
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Outside stay',
      location: { type: 'Point', coordinates: [-72, 40] },
    });
    await makeSearchableListing(host, { title: 'Unlocated stay' });

    const response = await request(app)
      .get('/api/listings')
      .query({ lat: '40', lng: '-73', radiusKm: '10' });

    expect(response.status).toBe(200);
    expect(response.body.listings.map((listing) => listing._id)).toEqual([
      nearby._id.toString(),
    ]);
    expect(response.body.total).toBe(1);
  });

  test('ordinary destination searches include listings without coordinates', async () => {
    const host = await makeUser();
    const unlocated = await makeSearchableListing(host, { title: 'Unlocated stay' });

    const response = await request(app)
      .get('/api/listings')
      .query({ city: 'Test City' });

    expect(response.status).toBe(200);
    expect(response.body.listings.map((listing) => listing._id)).toContain(
      unlocated._id.toString()
    );
  });

  test('combines geospatial search with destination, price, capacity, property, and rating filters', async () => {
    const host = await makeUser();
    const matching = await makeSearchableListing(host, {
      title: 'Matching stay',
      propertyType: 'apartment',
      city: 'Test City',
      pricePerNight: 120,
      capacity: 4,
      averageRating: 4.5,
      amenities: ['Wi-Fi', 'Pool'],
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Wrong city',
      city: 'Other City',
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Wrong type',
      propertyType: 'house',
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Low rating',
      averageRating: 2,
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Too expensive',
      pricePerNight: 300,
      location: { type: 'Point', coordinates: [-73.01, 40] },
    });
    await makeSearchableListing(host, {
      title: 'Too far',
      location: { type: 'Point', coordinates: [-72, 40] },
    });

    const response = await request(app)
      .get('/api/listings')
      .query({
        city: 'Test City',
        propertyType: 'apartment',
        minPrice: '100',
        maxPrice: '200',
        guests: '3',
        minRating: '4',
        'amenities[]': ['Wi-Fi', 'Pool'],
        lat: '40',
        lng: '-73',
        radiusKm: '10',
      });

    expect(response.status).toBe(200);
    expect(response.body.listings.map((listing) => listing._id)).toEqual([
      matching._id.toString(),
    ]);
    expect(response.body.total).toBe(1);
  });

  test('coordinate updates move a listing into the requested search area', async () => {
    const host = await makeUser();
    const listing = await makeSearchableListing(host);
    const updateResponse = await request(app)
      .put(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({ lat: '40', lng: '-73' });

    expect(updateResponse.status).toBe(200);
    const searchResponse = await request(app)
      .get('/api/listings')
      .query({ lat: '40', lng: '-73', radiusKm: '1' });

    expect(searchResponse.status).toBe(200);
    expect(searchResponse.body.listings.map((result) => result._id)).toContain(
      listing._id.toString()
    );
  });

  test('rejects invalid GeoJSON coordinates at the model boundary', async () => {
    const host = await makeUser();

    await expect(
      makeSearchableListing(host, {
        location: { type: 'Point', coordinates: [181, 91] },
      })
    ).rejects.toMatchObject({ name: 'ValidationError' });
  });
});

describe('listing pagination and sorting', () => {
  test('uses the default page and limit and reports complete result metadata', async () => {
    const host = await makeUser();
    await Promise.all([
      makeSearchableListing(host, { title: 'Page result one' }),
      makeSearchableListing(host, { title: 'Page result two' }),
    ]);

    const response = await request(app).get('/api/listings');

    expect(response.status).toBe(200);
    expect(response.body.listings).toHaveLength(2);
    expect(response.body).toMatchObject({
      page: 1,
      currentPage: 1,
      limit: 12,
      total: 2,
      totalPages: 1,
      pages: 1,
      resultCount: 2,
    });
  });

  test('returns the requested page while preserving the total matching count', async () => {
    const host = await makeUser();
    await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        makeSearchableListing(host, { title: `Page result ${index}` })
      )
    );

    const response = await request(app)
      .get('/api/listings')
      .query({ page: 2, limit: 2 });

    expect(response.status).toBe(200);
    expect(response.body.listings).toHaveLength(2);
    expect(response.body).toMatchObject({
      page: 2,
      currentPage: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
      pages: 3,
      resultCount: 2,
    });
  });

  test.each([
    [{ page: '0' }],
    [{ page: '-1' }],
    [{ page: 'not-a-number' }],
    [{ page: '1.5' }],
    [{ page: '1000001' }],
    [{ page: ['1', '2'] }],
    [{ limit: '0' }],
    [{ limit: '-5' }],
    [{ limit: 'many' }],
    [{ limit: '1.5' }],
    [{ limit: '51' }],
    [{ limit: ['10', '20'] }],
  ])('rejects invalid pagination query %#', async (params) => {
    const response = await request(app).get('/api/listings').query(params);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid listing search');
  });

  test('accepts the maximum page size and caps the returned page at available results', async () => {
    const host = await makeUser();
    await makeSearchableListing(host);

    const response = await request(app)
      .get('/api/listings')
      .query({ limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(50);
    expect(response.body.listings).toHaveLength(1);
    expect(response.body.total).toBe(1);
  });

  test('supports each allowlisted sort and uses a stable ID tie-breaker', async () => {
    const host = await makeUser();
    const fixedDate = new Date('2026-01-01T00:00:00.000Z');
    const listings = await Promise.all([
      makeSearchableListing(host, {
        _id: new mongoose.Types.ObjectId('000000000000000000000003'),
        title: 'Most expensive',
        pricePerNight: 300,
        averageRating: 4,
      }),
      makeSearchableListing(host, {
        _id: new mongoose.Types.ObjectId('000000000000000000000001'),
        title: 'First tied result',
        pricePerNight: 100,
        averageRating: 5,
      }),
      makeSearchableListing(host, {
        _id: new mongoose.Types.ObjectId('000000000000000000000002'),
        title: 'Second tied result',
        pricePerNight: 100,
        averageRating: 5,
      }),
    ]);
    await Promise.all([
      Listing.collection.updateOne(
        { _id: listings[0]._id },
        { $set: { createdAt: new Date('2026-01-03T00:00:00.000Z') } }
      ),
      Listing.collection.updateOne(
        { _id: listings[1]._id },
        { $set: { createdAt: fixedDate } }
      ),
      Listing.collection.updateOne(
        { _id: listings[2]._id },
        { $set: { createdAt: new Date('2026-01-02T00:00:00.000Z') } }
      ),
    ]);
    const cases = [
      ['newest', [listings[0]._id, listings[2]._id, listings[1]._id]],
      ['price_asc', [listings[1]._id, listings[2]._id, listings[0]._id]],
      ['price_desc', [listings[0]._id, listings[1]._id, listings[2]._id]],
      ['rating_desc', [listings[1]._id, listings[2]._id, listings[0]._id]],
      ['-averageRating', [listings[1]._id, listings[2]._id, listings[0]._id]],
    ];

    for (const [sort, expectedIds] of cases) {
      const response = await request(app)
        .get('/api/listings')
        .query({ sort });

      expect(response.status).toBe(200);
      expect(response.body.listings.map((listing) => listing._id)).toEqual(
        expectedIds.map((id) => id.toString())
      );
    }
  });

  test.each([
    ['arbitrary field', 'host'],
    ['MongoDB sort syntax', '{"pricePerNight":-1}'],
    ['unknown option', 'popular'],
  ])('rejects unsupported sort value: %s', async (_label, sort) => {
    const response = await request(app)
      .get('/api/listings')
      .query({ sort });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'sort' })])
    );
  });

  test('applies ordinary filters before pagination and counts all filtered matches', async () => {
    const host = await makeUser();
    await Promise.all([
      makeSearchableListing(host, { city: 'Filtered City', pricePerNight: 100 }),
      makeSearchableListing(host, { city: 'Filtered City', pricePerNight: 120 }),
      makeSearchableListing(host, { city: 'Filtered City', pricePerNight: 140 }),
      makeSearchableListing(host, { city: 'Filtered City', pricePerNight: 400 }),
      makeSearchableListing(host, { city: 'Other City', pricePerNight: 100 }),
    ]);

    const response = await request(app)
      .get('/api/listings')
      .query({
        city: 'Filtered City',
        maxPrice: 200,
        page: 2,
        limit: 1,
        sort: 'price_asc',
      });

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.totalPages).toBe(3);
    expect(response.body.resultCount).toBe(1);
    expect(response.body.listings[0].pricePerNight).toBe(120);
  });

  test('applies geospatial filters before pagination and reports the full nearby count', async () => {
    const host = await makeUser();
    await Promise.all([
      makeSearchableListing(host, {
        title: 'Nearby one',
        location: { type: 'Point', coordinates: [-73.01, 40] },
      }),
      makeSearchableListing(host, {
        title: 'Nearby two',
        location: { type: 'Point', coordinates: [-73.02, 40] },
      }),
      makeSearchableListing(host, {
        title: 'Outside radius',
        location: { type: 'Point', coordinates: [-72, 40] },
      }),
    ]);

    const response = await request(app)
      .get('/api/listings')
      .query({ lat: 40, lng: -73, radiusKm: 10, page: 2, limit: 1 });

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(2);
    expect(response.body.totalPages).toBe(2);
    expect(response.body.resultCount).toBe(1);
  });

  test('returns an empty page with zero total pages when no listings match', async () => {
    const response = await request(app)
      .get('/api/listings')
      .query({ city: 'No matching destination' });

    expect(response.status).toBe(200);
    expect(response.body.listings).toEqual([]);
    expect(response.body).toMatchObject({
      total: 0,
      totalPages: 0,
      pages: 0,
      resultCount: 0,
    });
  });
});

describe('public listing visibility', () => {
  test('includes legacy approved and available listings without suspension state in paginated results', async () => {
    const host = await makeUser();
    const ordinary = await makeSearchableListing(host, { title: 'Ordinary published stay' });
    const legacyId = new mongoose.Types.ObjectId();
    await Listing.collection.insertOne({
      _id: legacyId,
      host: host._id,
      title: 'Legacy published stay',
      description: 'An older approved listing without the suspension field.',
      propertyType: 'apartment',
      address: '3 Test Street',
      city: 'Test City',
      country: 'Test Country',
      pricePerNight: 110,
      capacity: 2,
      bedrooms: 1,
      bathrooms: 1,
      isApproved: true,
      isAvailable: true,
    });

    await makeStoredListing(host, {
      title: 'Suspended listing remains hidden',
      isApproved: true,
      isAvailable: true,
      isSuspended: true,
    });

    const firstPage = await request(app)
      .get('/api/listings')
      .query({ page: 1, limit: 1, sort: 'newest' });
    const secondPage = await request(app)
      .get('/api/listings')
      .query({ page: 2, limit: 1, sort: 'newest' });

    expect(firstPage.status).toBe(200);
    expect(secondPage.status).toBe(200);
    expect(firstPage.body.total).toBe(2);
    expect(secondPage.body.total).toBe(2);
    expect(firstPage.body.totalPages).toBe(2);
    expect(secondPage.body.totalPages).toBe(2);
    expect([
      ...firstPage.body.listings.map(({ _id }) => _id),
      ...secondPage.body.listings.map(({ _id }) => _id),
    ].sort()).toEqual([ordinary._id.toString(), legacyId.toString()].sort());
  });

  test('returns mixed-currency listings with their original currencies intact', async () => {
    const host = await makeUser();
    const usd = await makeSearchableListing(host, {
      title: 'USD stay', currency: 'usd', pricePerNight: 40,
    });
    const inr = await makeSearchableListing(host, {
      title: 'INR stay', currency: 'inr', pricePerNight: 40,
    });

    const response = await request(app).get('/api/listings').query({ limit: 50 });
    const byId = new Map(response.body.listings.map((listing) => [listing._id, listing]));

    expect(response.status).toBe(200);
    expect(byId.get(usd._id.toString()).currency).toBe('usd');
    expect(byId.get(inr._id.toString()).currency).toBe('inr');

    const priceFiltered = await request(app)
      .get('/api/listings')
      .query({ minPrice: 30, maxPrice: 50, currency: 'inr' });
    expect(priceFiltered.body.listings.map(({ _id }) => _id)).toEqual([
      inr._id.toString(),
    ]);
  });

  test('public search excludes pending, rejected, suspended, and unavailable listings', async () => {
    const host = await makeUser();
    const visible = await makeSearchableListing(host, { title: 'Visible published stay' });
    await makeStoredListing(host, {
      title: 'Pending stay',
      isApproved: false,
      isSuspended: false,
    });
    await makeStoredListing(host, {
      title: 'Rejected stay',
      isApproved: false,
      isSuspended: true,
    });
    await makeStoredListing(host, {
      title: 'Suspended stay',
      isApproved: true,
      isSuspended: true,
    });
    await makeStoredListing(host, {
      title: 'Unavailable stay',
      isApproved: true,
      isAvailable: false,
      isSuspended: false,
    });

    const response = await request(app).get('/api/listings');

    expect(response.status).toBe(200);
    expect(response.body.listings.map((listing) => listing._id)).toEqual([
      visible._id.toString(),
    ]);
  });

  test('direct detail enforces public visibility while preserving owner and admin access', async () => {
    const host = await makeUser('host');
    const otherHost = await makeUser('host');
    const guest = await makeUser('guest');
    const admin = await makeUser('admin');
    const pending = await makeStoredListing(host, {
      isApproved: false,
      isSuspended: false,
    });
    const suspended = await makeStoredListing(host, {
      isApproved: true,
      isSuspended: true,
    });
    const visible = await makeSearchableListing(host);

    const anonymousPending = await request(app).get(`/api/listings/${pending._id}`);
    const otherHostPending = await request(app)
      .get(`/api/listings/${pending._id}`)
      .set('Authorization', `Bearer ${tokenFor(otherHost)}`);
    const guestSuspended = await request(app)
      .get(`/api/listings/${suspended._id}`)
      .set('Authorization', `Bearer ${tokenFor(guest)}`);
    const ownerPending = await request(app)
      .get(`/api/listings/${pending._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`);
    const ownerSuspended = await request(app)
      .get(`/api/listings/${suspended._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`);
    const adminSuspended = await request(app)
      .get(`/api/listings/${suspended._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    const anonymousVisible = await request(app).get(`/api/listings/${visible._id}`);

    expect(anonymousPending.status).toBe(404);
    expect(otherHostPending.status).toBe(404);
    expect(guestSuspended.status).toBe(404);
    expect(ownerPending.status).toBe(200);
    expect(ownerSuspended.status).toBe(200);
    expect(adminSuspended.status).toBe(200);
    expect(anonymousVisible.status).toBe(200);
    expect(ownerPending.body.listing._id).toBe(pending._id.toString());
  });

  test('rejects malformed listing IDs before querying', async () => {
    const response = await request(app).get('/api/listings/not-an-object-id');
    expect(response.status).toBe(400);
  });

  test('rejects unsupported listing currency filters', async () => {
    const response = await request(app).get('/api/listings').query({ currency: 'jpy' });
    expect(response.status).toBe(400);
  });
});

describe('host listing moderation feedback', () => {
  test('returns the latest moderation reason with only the host own listings', async () => {
    const host = await makeUser('host');
    const otherHost = await makeUser('host');
    const admin = await makeUser('admin');
    const rejectedListing = await makeStoredListing(host, {
      isApproved: false,
      isSuspended: true,
    });
    await makeStoredListing(otherHost, { title: 'Another host listing' });
    await AdminAuditLog.create({
      admin: admin._id,
      action: 'reject',
      entityType: 'listing',
      entityId: rejectedListing._id,
      reason: 'Please add clear bedroom photos.',
    });

    const response = await request(app)
      .get('/api/listings/host')
      .set('Authorization', `Bearer ${tokenFor(host)}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      _id: rejectedListing._id.toString(),
      moderation: {
        action: 'reject',
        reason: 'Please add clear bedroom photos.',
      },
    });
  });
});
