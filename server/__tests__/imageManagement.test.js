import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const cloudinaryUpload = jest.fn();
const cloudinaryDestroy = jest.fn();

await jest.unstable_mockModule('../config/cloudinary.js', () => ({
  default: {
    uploader: {
      upload_stream: cloudinaryUpload,
      destroy: cloudinaryDestroy,
    },
  },
}));

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Listing } = await import('../models/Listing.js');
const { default: CloudinaryCleanupJob } = await import('../models/CloudinaryCleanupJob.js');

const validPngBuffer = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

let mongoServer;
let userSequence = 0;
let uploadSequence = 0;

const makeUser = async (values = {}) => {
  userSequence += 1;
  return User.create({
    name: 'Image Test User',
    email: `image-user-${userSequence}@example.com`,
    password: 'secure-password',
    role: 'host',
    isHost: true,
    ...values,
  });
};

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const makeListing = (host, images = []) =>
  Listing.create({
    host: host._id,
    title: 'Image Management Stay',
    description: 'A listing for image management tests.',
    propertyType: 'apartment',
    address: '1 Test Street',
    city: 'Test City',
    country: 'Test Country',
    pricePerNight: 100,
    capacity: 4,
    bedrooms: 2,
    bathrooms: 1,
    images,
    coverImage: images[0]?.url || '',
  });

const storedImages = [
  {
    url: 'https://images.example.test/first.png',
    publicId: 'sapphireiq/listings/first',
    alt: 'First image',
  },
  {
    url: 'https://images.example.test/second.png',
    publicId: 'sapphireiq/listings/second',
    alt: 'Second image',
  },
];

const imageUpload = (path, user, fields = {}, files = []) => {
  let req = request(app)
    .put(path)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

  if (files.length === 0) {
    return req.send(fields);
  }

  Object.entries(fields).forEach(([key, value]) => {
    req = req.field(key, Array.isArray(value) ? JSON.stringify(value) : value);
  });
  files.forEach((file, index) => {
    req = req.attach(file.field || 'images', file.buffer || validPngBuffer, {
      filename: file.filename || `image-${index}.png`,
      contentType: file.contentType || 'image/png',
    });
  });
  return req;
};

const profileImageUpload = (user, options = {}) => {
  let req = request(app)
    .put('/api/auth/profile/avatar')
    .set('Authorization', `Bearer ${tokenFor(user)}`);
  if (options.userId) {
    req = req.field('userId', options.userId);
  }
  if (options.noFile) {
    return req;
  }
  return req.attach('image', options.buffer || validPngBuffer, {
    filename: options.filename || 'avatar.png',
    contentType: options.contentType || 'image/png',
  });
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Listing.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(async () => {
  userSequence = 0;
  uploadSequence = 0;
  cloudinaryUpload.mockReset();
  cloudinaryDestroy.mockReset();
  cloudinaryUpload.mockImplementation((options, callback) => ({
    end: () => {
      uploadSequence += 1;
      callback(null, {
        secure_url: `https://images.example.test/upload-${uploadSequence}.png`,
        public_id: `${options.folder}/upload-${uploadSequence}`,
      });
    },
  }));
  cloudinaryDestroy.mockResolvedValue({ result: 'ok' });
  await Promise.all([
    Listing.deleteMany({}),
    User.deleteMany({}),
    CloudinaryCleanupJob.deleteMany({}),
  ]);
});

describe('listing image management', () => {
  test('preserves stored images when updating listing details without image changes', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { title: 'Details only update' }
    );

    expect(response.status).toBe(200);
    const saved = await Listing.findById(listing._id);
    expect(saved.images.map((image) => image.publicId)).toEqual(
      storedImages.map((image) => image.publicId)
    );
    expect(cloudinaryUpload).not.toHaveBeenCalled();
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
  });

  test('adds new listing images while preserving retained existing images', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{ buffer: validPngBuffer }]
    );

    expect(response.status).toBe(200);
    const saved = await Listing.findById(listing._id);
    expect(saved.images.map((image) => image.publicId)).toEqual([
      storedImages[0].publicId,
      storedImages[1].publicId,
      'sapphireiq/listings/upload-1',
    ]);
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
  });

  test('removes only explicitly deselected stored images after the database update', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    cloudinaryDestroy.mockImplementation(async (publicId) => {
      const saved = await Listing.findById(listing._id);
      expect(saved.images.map((image) => image.publicId)).not.toContain(publicId);
      return { result: 'ok' };
    });

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: [storedImages[1].publicId] }
    );

    expect(response.status).toBe(200);
    expect(cloudinaryDestroy).toHaveBeenCalledTimes(1);
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      storedImages[0].publicId,
      { resource_type: 'image' }
    );
    expect((await Listing.findById(listing._id)).images.map((image) => image.publicId))
      .toEqual([storedImages[1].publicId]);
  });

  test('rejects unknown client image identifiers without deleting Cloudinary assets', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: ['attacker-controlled/public-id'] }
    );

    expect(response.status).toBe(400);
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
    expect(cloudinaryUpload).not.toHaveBeenCalled();
    expect((await Listing.findById(listing._id)).images).toHaveLength(2);
  });

  test('prevents another host from removing listing images', async () => {
    const owner = await makeUser();
    const otherHost = await makeUser();
    const listing = await makeListing(owner, storedImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      otherHost,
      { retainedImageIds: [] }
    );

    expect(response.status).toBe(403);
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
    expect((await Listing.findById(listing._id)).images).toHaveLength(2);
  });

  test('rejects invalid image MIME types and mismatched file contents', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    const invalidMime = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{ filename: 'invalid.txt', contentType: 'text/plain' }]
    );
    const invalidSignature = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{ filename: 'spoofed.png', buffer: Buffer.from('not an image') }]
    );

    expect(invalidMime.status).toBe(400);
    expect(invalidSignature.status).toBe(400);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('rejects oversized uploads and more than ten uploaded files', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    const retainedImageIds = storedImages.map((image) => image.publicId);
    const oversized = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds },
      [{ buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }]
    );
    const tooManyFiles = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds },
      Array.from({ length: 11 }, () => ({}))
    );

    expect(oversized.status).toBe(400);
    expect(tooManyFiles.status).toBe(400);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('rejects a final listing image count above ten before uploading', async () => {
    const host = await makeUser();
    const tenImages = Array.from({ length: 10 }, (_, index) => ({
      url: `https://images.example.test/${index}.png`,
      publicId: `sapphireiq/listings/${index}`,
      alt: `Image ${index}`,
    }));
    const listing = await makeListing(host, tenImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: tenImages.map((image) => image.publicId) },
      [{}]
    );

    expect(response.status).toBe(400);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
  });

  test('cleans up partially uploaded images and preserves old images after an upload failure', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    cloudinaryUpload
      .mockImplementationOnce((options, callback) => ({
        end: () => callback(null, {
          secure_url: 'https://images.example.test/new.png',
          public_id: 'sapphireiq/listings/new',
        }),
      }))
      .mockImplementationOnce((options, callback) => ({
        end: () => callback(new Error('provider secret detail')),
      }));

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{}, {}]
    );

    expect(response.status).toBe(502);
    expect(response.text).not.toContain('provider secret detail');
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      'sapphireiq/listings/new',
      { resource_type: 'image' }
    );
    expect((await Listing.findById(listing._id)).images.map((image) => image.publicId))
      .toEqual(storedImages.map((image) => image.publicId));
  });

  test('cleans up newly uploaded images when the listing database save fails', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    jest.spyOn(Listing.prototype, 'save').mockRejectedValueOnce(new Error('database details'));

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{}]
    );

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('database details');
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      'sapphireiq/listings/upload-1',
      { resource_type: 'image' }
    );
    expect((await Listing.findById(listing._id)).images.map((image) => image.publicId))
      .toEqual(storedImages.map((image) => image.publicId));
  });

  test('queues a newly uploaded listing image when rollback deletion fails', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(Listing.prototype, 'save').mockRejectedValueOnce(new Error('database details'));
    cloudinaryDestroy.mockRejectedValue(new Error('provider down'));

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: storedImages.map((image) => image.publicId) },
      [{}]
    );

    expect(response.status).toBe(500);
    const queued = await CloudinaryCleanupJob.find({ publicId: 'sapphireiq/listings/upload-1' });
    expect(queued).toHaveLength(1);
    expect(queued[0].status).toBe('pending');
  });

  test('cleans up newly uploaded images when listing creation fails to persist', async () => {
    const host = await makeUser();
    jest.spyOn(Listing, 'create').mockRejectedValueOnce(new Error('database details'));
    const fields = {
      title: 'Create failure stay',
      description: 'A valid listing submitted for a persistence failure test.',
      propertyType: 'apartment',
      address: '1 Test Street',
      city: 'Test City',
      country: 'Test Country',
      pricePerNight: '100',
      capacity: '2',
      bedrooms: '1',
      bathrooms: '1',
    };
    let req = request(app)
      .post('/api/listings')
      .set('Authorization', `Bearer ${tokenFor(host)}`);
    Object.entries(fields).forEach(([key, value]) => {
      req = req.field(key, value);
    });
    const response = await req.attach('images', validPngBuffer, {
      filename: 'create.png',
      contentType: 'image/png',
    });

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('database details');
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      'sapphireiq/listings/upload-1',
      { resource_type: 'image' }
    );
    expect(await Listing.countDocuments()).toBe(0);
  });

  test('reports failed post-save Cloudinary cleanup without reverting the listing update', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    cloudinaryDestroy.mockRejectedValue(new Error('provider secret detail'));

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      host,
      { retainedImageIds: [storedImages[1].publicId] }
    );

    expect(response.status).toBe(200);
    expect(response.headers['x-cloudinary-cleanup-pending']).toBe('true');
    expect(response.text).not.toContain('provider secret detail');
    expect((await Listing.findById(listing._id)).images.map((image) => image.publicId))
      .toEqual([storedImages[1].publicId]);
  });

  test('deletes listing images only after authorized listing deletion succeeds', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    cloudinaryDestroy.mockImplementation(async (publicId) => {
      expect(await Listing.findById(listing._id)).toBeNull();
      return { result: 'ok' };
    });

    const response = await request(app)
      .delete(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`);

    expect(response.status).toBe(200);
    expect(cloudinaryDestroy).toHaveBeenCalledTimes(2);
  });

  test('does not delete listing images when the database deletion fails', async () => {
    const host = await makeUser();
    const listing = await makeListing(host, storedImages);
    jest.spyOn(Listing.prototype, 'deleteOne').mockRejectedValueOnce(new Error('database details'));

    const response = await request(app)
      .delete(`/api/listings/${listing._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`);

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('database details');
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
    expect(await Listing.findById(listing._id)).not.toBeNull();
  });

  test('allows an admin to remove images from a listing they are authorized to manage', async () => {
    const owner = await makeUser();
    const admin = await makeUser({ role: 'admin', isHost: false });
    const listing = await makeListing(owner, storedImages);

    const response = await imageUpload(
      `/api/listings/${listing._id}`,
      admin,
      { retainedImageIds: [storedImages[1].publicId] }
    );

    expect(response.status).toBe(200);
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      storedImages[0].publicId,
      { resource_type: 'image' }
    );
    expect((await Listing.findById(listing._id)).images.map((image) => image.publicId))
      .toEqual([storedImages[1].publicId]);
  });
});

describe('profile image management', () => {
  test('uploads a profile image and keeps the Cloudinary public ID private', async () => {
    const user = await makeUser({ role: 'guest', isHost: false });

    const response = await profileImageUpload(user);
    const saved = await User.findById(user._id).select('+avatarPublicId');

    expect(response.status).toBe(200);
    expect(saved.avatar).toBe('https://images.example.test/upload-1.png');
    expect(saved.avatarPublicId).toBe('sapphireiq/profiles/upload-1');
    expect(response.body.avatarPublicId).toBeUndefined();
  });

  test('replaces the profile image and deletes the old asset after saving', async () => {
    const user = await makeUser({
      avatar: 'https://images.example.test/old.png',
      avatarPublicId: 'sapphireiq/profiles/old',
    });
    cloudinaryDestroy.mockImplementation(async (publicId) => {
      const saved = await User.findById(user._id).select('+avatarPublicId');
      expect(saved.avatarPublicId).toBe('sapphireiq/profiles/upload-1');
      expect(publicId).toBe('sapphireiq/profiles/old');
      return { result: 'ok' };
    });

    const response = await profileImageUpload(user);

    expect(response.status).toBe(200);
    expect(response.body.avatar).toBe('https://images.example.test/upload-1.png');
    expect(cloudinaryDestroy).toHaveBeenCalledTimes(1);
  });

  test('uses the authenticated user identity instead of a client-supplied user ID', async () => {
    const user = await makeUser({ role: 'guest', isHost: false });
    const otherUser = await makeUser({ role: 'guest', isHost: false });

    const response = await profileImageUpload(user, { userId: otherUser._id.toString() });
    const updatedUser = await User.findById(user._id);
    const unchangedOtherUser = await User.findById(otherUser._id);

    expect(response.status).toBe(200);
    expect(updatedUser.avatar).toBe('https://images.example.test/upload-1.png');
    expect(unchangedOtherUser.avatar).toBe('');
  });

  test('rejects missing, invalid MIME, and oversized profile images', async () => {
    const user = await makeUser({ role: 'guest', isHost: false });
    const missing = await profileImageUpload(user, { noFile: true });
    const invalidMime = await profileImageUpload(user, {
      filename: 'avatar.txt',
      contentType: 'text/plain',
    });
    const oversized = await profileImageUpload(user, {
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    });

    expect(missing.status).toBe(400);
    expect(invalidMime.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(cloudinaryUpload).not.toHaveBeenCalled();
  });

  test('does not replace the stored profile image when Cloudinary upload fails', async () => {
    const user = await makeUser({
      role: 'guest',
      isHost: false,
      avatar: 'https://images.example.test/old.png',
      avatarPublicId: 'sapphireiq/profiles/old',
    });
    cloudinaryUpload.mockImplementationOnce((options, callback) => ({
      end: () => callback(new Error('provider secret detail')),
    }));

    const response = await profileImageUpload(user);
    const saved = await User.findById(user._id);

    expect(response.status).toBe(502);
    expect(response.text).not.toContain('provider secret detail');
    expect(saved.avatar).toBe('https://images.example.test/old.png');
    expect(cloudinaryDestroy).not.toHaveBeenCalled();
  });

  test('cleans up the uploaded profile image when the database save fails', async () => {
    const user = await makeUser({ role: 'guest', isHost: false });
    jest.spyOn(User.prototype, 'save').mockRejectedValueOnce(new Error('database details'));

    const response = await profileImageUpload(user);

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('database details');
    expect(cloudinaryDestroy).toHaveBeenCalledWith(
      'sapphireiq/profiles/upload-1',
      { resource_type: 'image' }
    );
    expect((await User.findById(user._id)).avatar).toBe('');
  });

  test('keeps the new profile image when deletion of the old asset fails', async () => {
    const user = await makeUser({
      role: 'guest',
      isHost: false,
      avatar: 'https://images.example.test/old.png',
      avatarPublicId: 'sapphireiq/profiles/old',
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    cloudinaryDestroy.mockRejectedValue(new Error('provider secret detail'));

    const response = await profileImageUpload(user);

    expect(response.status).toBe(200);
    expect(response.headers['x-cloudinary-cleanup-pending']).toBe('true');
    expect(response.text).not.toContain('provider secret detail');
    expect((await User.findById(user._id)).avatar)
      .toBe('https://images.example.test/upload-1.png');
  });
});
