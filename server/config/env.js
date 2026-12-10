const PLACEHOLDER_VALUES = new Set([
  'change-me',
  'your_jwt_secret',
  'your_super_secret_jwt_key_change_me',
  'your_api_key',
  'your_webhook_secret',
  '<user>',
]);

const isPlaceholder = (value) =>
  !value ||
  PLACEHOLDER_VALUES.has(value.trim()) ||
  value.toLowerCase().includes('replace-with') ||
  value.toLowerCase().includes('your_') ||
  value.toLowerCase().includes('placeholder') ||
  value.includes('...') ||
  value.includes('<user>') ||
  value.includes('<password>');

export const validateEnvironment = () => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const errors = [];

  if (!process.env.MONGODB_URI || isPlaceholder(process.env.MONGODB_URI)) {
    errors.push('MONGODB_URI must be configured');
  }

  if (nodeEnv !== 'test') {
    if (!process.env.JWT_SECRET || isPlaceholder(process.env.JWT_SECRET)) {
      errors.push('JWT_SECRET must be configured');
    }

    if (
      process.env.STRIPE_ENABLED !== undefined &&
      !['true', 'false'].includes(process.env.STRIPE_ENABLED)
    ) {
      errors.push('STRIPE_ENABLED must be true or false');
    }

    if (process.env.STRIPE_ENABLED === 'true') {
      if (
        !process.env.STRIPE_SECRET_KEY ||
        isPlaceholder(process.env.STRIPE_SECRET_KEY) ||
        !/^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(process.env.STRIPE_SECRET_KEY)
      ) {
        errors.push('STRIPE_SECRET_KEY must be configured when Stripe is enabled');
      }
      if (
        !process.env.STRIPE_WEBHOOK_SECRET ||
        isPlaceholder(process.env.STRIPE_WEBHOOK_SECRET) ||
        !/^whsec_[A-Za-z0-9]{8,}$/.test(process.env.STRIPE_WEBHOOK_SECRET)
      ) {
        errors.push('STRIPE_WEBHOOK_SECRET must be configured when Stripe is enabled');
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join('; ')}`);
  }

  return true;
};
