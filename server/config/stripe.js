import Stripe from 'stripe';

const secretKey = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const stripeEnabled = process.env.STRIPE_ENABLED === 'true';
const hasValidSecretKey =
  typeof secretKey === 'string' &&
  /^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(secretKey) &&
  !/your_|placeholder|\.\.\./i.test(secretKey);
const hasValidWebhookSecret =
  typeof webhookSecret === 'string' &&
  /^whsec_[A-Za-z0-9]{8,}$/.test(webhookSecret) &&
  !/your_|placeholder|\.\.\./i.test(webhookSecret);

export const stripe =
  stripeEnabled && hasValidSecretKey && hasValidWebhookSecret
    ? new Stripe(secretKey, { apiVersion: '2024-12-18.acacia' })
    : null;

export const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';