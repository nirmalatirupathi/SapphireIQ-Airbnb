import { validateEnvironment } from '../config/env.js';

describe('environment validation', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('accepts test environment configuration', () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/test';

    expect(validateEnvironment()).toBe(true);
  });

  test('rejects missing MongoDB configuration', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.MONGODB_URI;

    expect(() => validateEnvironment()).toThrow(
      'Environment validation failed: MONGODB_URI'
    );
  });

  test('rejects placeholder JWT secret in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'your_super_secret_jwt_key_change_me';

    expect(() => validateEnvironment()).toThrow('JWT_SECRET');
  });

  test('requires Stripe settings only when Stripe is enabled', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'true';
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    expect(() => validateEnvironment()).toThrow('STRIPE_SECRET_KEY');
  });

  test('rejects invalid Stripe API key formats when Stripe is enabled', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'true';
    process.env.STRIPE_SECRET_KEY = 'not-a-stripe-key';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_1234567890';

    expect(() => validateEnvironment()).toThrow('STRIPE_SECRET_KEY');
  });

  test('allows Stripe to remain disabled without Stripe credentials', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'false';
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    expect(validateEnvironment()).toBe(true);
  });

  test('rejects an invalid Stripe enablement value', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'yes';

    expect(() => validateEnvironment()).toThrow('STRIPE_ENABLED');
  });

  test('requires a webhook signing secret when Stripe is enabled', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_placeholder';

    expect(() => validateEnvironment()).toThrow('STRIPE_WEBHOOK_SECRET');
  });

  test('accepts explicit Stripe configuration with safe key formats', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/sapphireiq';
    process.env.JWT_SECRET = 'a-long-random-production-secret';
    process.env.STRIPE_ENABLED = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_test_1234567890';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_1234567890';

    expect(validateEnvironment()).toBe(true);
  });
});
