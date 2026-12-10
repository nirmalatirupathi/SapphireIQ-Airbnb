import { jest } from '@jest/globals';
import Stripe from 'stripe';

jest.unstable_mockModule('dotenv/config', () => {
  process.env.STRIPE_ENABLED = 'true';
  process.env.STRIPE_SECRET_KEY = 'sk_test_1234567890';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_1234567890';
  return {};
});

const { default: app } = await import('../app.js');
const { stripe } = await import('../config/stripe.js');

describe('environment bootstrap ordering', () => {
  test('loads dotenv before application dependencies import Stripe configuration', () => {
    expect(app).toBeDefined();
    expect(stripe).toBeInstanceOf(Stripe);
  });
});
