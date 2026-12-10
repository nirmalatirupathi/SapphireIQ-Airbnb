import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-jwt-secret-with-enough-length';
process.env.JWT_EXPIRE = '1h';
process.env.STRIPE_ENABLED = 'false';
process.env.DOTENV_CONFIG_PATH = path.join(
  os.tmpdir(),
  `sapphireiq-test-env-${process.pid}`
);
process.env.MONGOMS_MD5_CHECK = 'false';
process.env.MONGOMS_VERSION = '7.0.14';
