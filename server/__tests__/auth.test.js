import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const users = new Map();
let userSequence = 1;
const userModel = {
  create: jest.fn(),
  findOne: jest.fn(),
  findById: jest.fn(),
  countDocuments: jest.fn(),
};
const listingModel = {
  find: jest.fn(),
  findById: jest.fn(),
  countDocuments: jest.fn(),
};
const bookingModel = {
  find: jest.fn(),
  findById: jest.fn(),
  countDocuments: jest.fn(),
  aggregate: jest.fn(),
};
const reviewModel = { countDocuments: jest.fn() };
const paymentModel = {};

const queryFor = (value) => ({
  select: jest.fn().mockResolvedValue(value),
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

const makeUser = (values = {}) => {
  const id = (userSequence++).toString(16).padStart(24, '0');
  const user = {
    _id: id,
    name: 'Test User',
    email: `user-${id}@example.com`,
    password: 'stored-hash',
    rawPassword: 'strong-password',
    role: 'guest',
    isHost: false,
    isSuspended: false,
    isActive: true,
    tokenVersion: 0,
    ...values,
    matchPassword: async function (password) {
      return password === this.rawPassword;
    },
    save: jest.fn(async function () {
      users.set(this._id, this);
      return this;
    }),
    toSafeObject: function () {
      const { password, rawPassword, ...safeUser } = this;
      return safeUser;
    },
  };
  users.set(id, user);
  return user;
};

userModel.create.mockImplementation(async (values) => makeUser(values));
userModel.findOne.mockImplementation(({ email }) =>
  queryFor([...users.values()].find((user) => user.email === email) || null)
);
userModel.findById.mockImplementation((id) => queryFor(users.get(id) || null));
userModel.countDocuments.mockResolvedValue(1);

listingModel.find.mockImplementation(() => ({
  distinct: jest.fn().mockResolvedValue([]),
}));
listingModel.findById.mockResolvedValue(null);
listingModel.countDocuments.mockResolvedValue(1);
bookingModel.find.mockImplementation(() => ({
  populate() { return this; },
  sort: jest.fn().mockResolvedValue([]),
}));
bookingModel.findById.mockImplementation(() => ({
  populate() { return this; },
  then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
}));
bookingModel.countDocuments.mockResolvedValue(1);
bookingModel.aggregate.mockResolvedValue([]);
reviewModel.countDocuments.mockResolvedValue(1);

await jest.unstable_mockModule('../models/User.js', () => ({ default: userModel }));
await jest.unstable_mockModule('../models/Listing.js', () => ({ default: listingModel }));
await jest.unstable_mockModule('../models/Booking.js', () => ({ default: bookingModel }));
await jest.unstable_mockModule('../models/Review.js', () => ({ default: reviewModel }));
await jest.unstable_mockModule('../models/Payment.js', () => ({ default: paymentModel }));

const { default: app } = await import('../app.js');

const tokenFor = (user, options = {}) =>
  jwt.sign(
    { id: user._id, tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    options
  );

const authenticated = (method, path, token) =>
  request(app)[method](path).set('Authorization', `Bearer ${token}`);

beforeEach(() => {
  users.clear();
  userSequence = 1;
  jest.clearAllMocks();
  userModel.create.mockImplementation(async (values) => makeUser(values));
  userModel.findOne.mockImplementation(({ email }) =>
    queryFor([...users.values()].find((user) => user.email === email) || null)
  );
  userModel.findById.mockImplementation((id) => queryFor(users.get(id) || null));
  userModel.countDocuments.mockResolvedValue(1);
  listingModel.find.mockImplementation(() => ({
    distinct: jest.fn().mockResolvedValue([]),
  }));
  listingModel.findById.mockResolvedValue(null);
  listingModel.countDocuments.mockResolvedValue(1);
  bookingModel.find.mockImplementation(() => ({
    populate() { return this; },
    sort: jest.fn().mockResolvedValue([]),
  }));
  bookingModel.findById.mockImplementation(() => ({
    populate() { return this; },
    then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
  }));
  bookingModel.countDocuments.mockResolvedValue(1);
  bookingModel.aggregate.mockResolvedValue([]);
  reviewModel.countDocuments.mockResolvedValue(1);
});

describe('registration and login security', () => {
  test('registration rejects malformed emails', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'not-an-email',
      password: 'strong-password',
    });

    expect(response.status).toBe(400);
    expect(userModel.create).not.toHaveBeenCalled();
  });

  test('registration rejects passwords shorter than eight characters', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'new@example.com',
      password: 'short',
    });

    expect(response.status).toBe(400);
    expect(userModel.create).not.toHaveBeenCalled();
  });

  test('registration trims names and normalizes email', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: ' Test User ',
      email: '  NEW@Example.COM ',
      password: 'strong-password',
      role: 'guest',
    });

    expect(response.status).toBe(201);
    expect(response.body.email).toBe('new@example.com');
    expect(userModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Test User', email: 'new@example.com' })
    );
  });

  test('registration prevents duplicate normalized emails', async () => {
    makeUser({ email: 'existing@example.com' });
    const response = await request(app).post('/api/auth/register').send({
      name: 'Duplicate User',
      email: ' Existing@Example.com ',
      password: 'strong-password',
    });

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/already exists/i);
  });

  test('registration cannot assign the admin role', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Attempted Admin',
      email: 'admin-attempt@example.com',
      password: 'strong-password',
      role: 'admin',
    });

    expect(response.status).toBe(400);
    expect(userModel.create).not.toHaveBeenCalled();
  });

  test('login succeeds with normalized email', async () => {
    const user = makeUser({ email: 'guest@example.com' });
    const response = await request(app).post('/api/auth/login').send({
      email: ' GUEST@Example.com ',
      password: 'strong-password',
    });

    expect(response.status).toBe(200);
    expect(response.body.token).toBeTruthy();
    expect(response.body.role).toBe('guest');
    expect(user.save).toHaveBeenCalled();
  });

  test('login returns a generic error for an incorrect password', async () => {
    makeUser({ email: 'guest@example.com' });
    const response = await request(app).post('/api/auth/login').send({
      email: 'guest@example.com',
      password: 'wrong-password',
    });

    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Invalid email or password');
  });

  test('password change increments tokenVersion and requires reauthentication', async () => {
    const user = makeUser();
    const response = await authenticated(
      'put',
      '/api/auth/password',
      tokenFor(user)
    ).send({
      currentPassword: 'strong-password',
      newPassword: 'new-strong-password',
    });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Password updated. Please log in again.');
    expect(user.password).toBe('new-strong-password');
    expect(user.tokenVersion).toBe(1);
    expect(user.save).toHaveBeenCalled();
  });

  test('previous JWT is rejected after password change', async () => {
    const user = makeUser();
    const previousToken = tokenFor(user);
    await authenticated('put', '/api/auth/password', previousToken).send({
      currentPassword: 'strong-password',
      newPassword: 'new-strong-password',
    });

    const response = await authenticated(
      'get',
      '/api/auth/profile',
      previousToken
    );

    expect(response.status).toBe(401);
  });

  test('incorrect current password does not change password or tokenVersion', async () => {
    const user = makeUser();
    const response = await authenticated(
      'put',
      '/api/auth/password',
      tokenFor(user)
    ).send({
      currentPassword: 'wrong-password',
      newPassword: 'new-strong-password',
    });

    expect(response.status).toBe(400);
    expect(user.password).toBe('stored-hash');
    expect(user.tokenVersion).toBe(0);
    expect(user.save).not.toHaveBeenCalled();
  });
});

describe('JWT verification and invalidation', () => {
  test('rejects a missing JWT', async () => {
    const response = await request(app).get('/api/auth/profile');

    expect(response.status).toBe(401);
  });

  test('rejects an invalid JWT', async () => {
    const response = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);
  });

  test('rejects an expired JWT', async () => {
    const user = makeUser();
    const token = tokenFor(user, { expiresIn: -1 });
    const response = await authenticated('get', '/api/auth/profile', token);

    expect(response.status).toBe(401);
  });

  test('rejects tokens for deleted users', async () => {
    const user = makeUser();
    const token = tokenFor(user);
    users.delete(user._id);
    const response = await authenticated('get', '/api/auth/profile', token);

    expect(response.status).toBe(401);
  });

  test('rejects suspended users', async () => {
    const user = makeUser({ isSuspended: true });
    const response = await authenticated('get', '/api/auth/profile', tokenFor(user));

    expect(response.status).toBe(401);
  });

  test('rejects inactive users', async () => {
    const user = makeUser({ isActive: false });
    const response = await authenticated('get', '/api/auth/profile', tokenFor(user));

    expect(response.status).toBe(401);
  });

  test('logout invalidates the user token version', async () => {
    const user = makeUser();
    const token = tokenFor(user);
    const logoutResponse = await authenticated('post', '/api/auth/logout', token);
    const profileResponse = await authenticated('get', '/api/auth/profile', token);

    expect(logoutResponse.status).toBe(200);
    expect(user.tokenVersion).toBe(1);
    expect(profileResponse.status).toBe(401);
  });
});

describe('role authorization and ownership', () => {
  test('guest cannot access host-only listings', async () => {
    const user = makeUser({ role: 'guest' });
    const response = await authenticated(
      'get',
      '/api/listings/host',
      tokenFor(user)
    );

    expect(response.status).toBe(403);
  });

  test('host can access host reservation routes', async () => {
    const user = makeUser({ role: 'host', isHost: true });
    const response = await authenticated(
      'get',
      '/api/host/reservations',
      tokenFor(user)
    );

    expect(response.status).toBe(200);
  });

  test('host cannot access admin routes', async () => {
    const user = makeUser({ role: 'host', isHost: true });
    const response = await authenticated('get', '/api/admin/stats', tokenFor(user));

    expect(response.status).toBe(403);
  });

  test('admin can access admin routes', async () => {
    const user = makeUser({ role: 'admin' });
    const response = await authenticated('get', '/api/admin/stats', tokenFor(user));

    expect(response.status).toBe(200);
  });

  test('profile updates cannot change role or host privileges', async () => {
    const user = makeUser({ role: 'guest', isHost: false });
    const response = await authenticated(
      'put',
      '/api/auth/profile',
      tokenFor(user)
    ).send({ role: 'admin', isHost: true });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('guest');
    expect(response.body.isHost).toBe(false);
  });

  test('host cannot modify another host listing', async () => {
    const user = makeUser({ role: 'host', isHost: true });
    listingModel.findById.mockResolvedValue({
      host: { toString: () => 'ffffffffffffffffffffffff' },
    });
    const response = await authenticated(
      'put',
      '/api/listings/aaaaaaaaaaaaaaaaaaaaaaaa',
      tokenFor(user)
    ).send({ title: 'Unauthorized edit' });

    expect(response.status).toBe(403);
  });

  test('guest cannot read another guest booking', async () => {
    const user = makeUser({ role: 'guest' });
    const otherGuestId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    bookingModel.findById.mockImplementation(() => ({
      populate() { return this; },
      then: (resolve, reject) =>
        Promise.resolve({
          guest: { _id: otherGuestId },
          listing: {},
        }).then(resolve, reject),
    }));
    const response = await authenticated(
      'get',
      '/api/bookings/cccccccccccccccccccccccc',
      tokenFor(user)
    );

    expect(response.status).toBe(403);
  });
});
