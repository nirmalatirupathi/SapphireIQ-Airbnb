import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';

const serverDirectory = fileURLToPath(new URL('../', import.meta.url));
const stripeConfigUrl = new URL('../config/stripe.js', import.meta.url).href;
const inspectStripeScript = `
  import Stripe from 'stripe';
  const { stripe } = await import(${JSON.stringify(stripeConfigUrl)});
  const expectedEnabled = process.env.EXPECT_STRIPE === 'true';
  if (expectedEnabled !== (stripe instanceof Stripe)) {
    throw new Error('Unexpected Stripe client state');
  }
  console.log(expectedEnabled ? 'enabled' : 'disabled');
`;

const inspectStripe = (stripeEnvironment) => {
  const environment = { ...process.env };
  for (const name of [
    'STRIPE_ENABLED',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'EXPECT_STRIPE',
  ]) {
    delete environment[name];
  }
  for (const [name, value] of Object.entries(stripeEnvironment)) {
    if (value === undefined) {
      delete environment[name];
    } else {
      environment[name] = value;
    }
  }

  return spawnSync(
    process.execPath,
    ['--input-type=module', '-e', inspectStripeScript],
    { cwd: serverDirectory, env: environment, encoding: 'utf8' }
  );
};

describe('Stripe client configuration', () => {
  test('initializes Stripe from valid environment supplied before module import', () => {
    const result = inspectStripe({
      STRIPE_ENABLED: 'true',
      STRIPE_SECRET_KEY: 'sk_test_1234567890',
      STRIPE_WEBHOOK_SECRET: 'whsec_1234567890',
      EXPECT_STRIPE: 'true',
    });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('enabled');
  });

  test('keeps Stripe disabled when explicitly disabled', () => {
    const result = inspectStripe({
      STRIPE_ENABLED: 'false',
      EXPECT_STRIPE: 'false',
    });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('disabled');
  });

  test.each([
    [
      'missing credentials',
      {
        STRIPE_ENABLED: 'true',
        STRIPE_SECRET_KEY: undefined,
        STRIPE_WEBHOOK_SECRET: undefined,
      },
    ],
    [
      'invalid API key',
      {
        STRIPE_ENABLED: 'true',
        STRIPE_SECRET_KEY: 'not-a-stripe-key',
        STRIPE_WEBHOOK_SECRET: 'whsec_1234567890',
      },
    ],
    [
      'invalid webhook secret',
      {
        STRIPE_ENABLED: 'true',
        STRIPE_SECRET_KEY: 'sk_test_1234567890',
        STRIPE_WEBHOOK_SECRET: 'invalid-webhook-secret',
      },
    ],
  ])('does not initialize Stripe with %s', (_description, environment) => {
    const result = inspectStripe({
      STRIPE_ENABLED: environment.STRIPE_ENABLED,
      STRIPE_SECRET_KEY: environment.STRIPE_SECRET_KEY,
      STRIPE_WEBHOOK_SECRET: environment.STRIPE_WEBHOOK_SECRET,
      EXPECT_STRIPE: 'false',
    });

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('disabled');
  });
});
