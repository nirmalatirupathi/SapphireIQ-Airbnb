import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreSession } from './restoreSession.js';

const setup = () => {
  const state = {
    user: null,
    cleared: false,
    errors: [],
  };
  return {
    state,
    options: {
      profileRequest: null,
      cachedUser: { _id: 'cached-user', role: 'guest' },
      onAuthenticated: (user) => { state.user = user; },
      onUnauthenticated: () => {
        state.cleared = true;
        state.user = null;
      },
      onConnectionError: (message) => state.errors.push(message),
    },
  };
};

test('invalid token clears the client session', async () => {
  const { state, options } = setup();
  options.profileRequest = async () => {
    throw { response: { status: 401 } };
  };

  const result = await restoreSession(options);

  assert.equal(result, 'invalid');
  assert.equal(state.cleared, true);
  assert.equal(state.user, null);
});

test('expired token clears the client session', async () => {
  const { state, options } = setup();
  options.profileRequest = async () => {
    throw { response: { status: 401, data: { message: 'Token expired' } } };
  };

  const result = await restoreSession(options);

  assert.equal(result, 'invalid');
  assert.equal(state.cleared, true);
  assert.equal(state.user, null);
});

test('network failure preserves the cached session and shows a connection error', async () => {
  const { state, options } = setup();
  options.profileRequest = async () => {
    throw { request: {} };
  };

  const result = await restoreSession(options);

  assert.equal(result, 'unverified');
  assert.equal(state.cleared, false);
  assert.deepEqual(state.user, options.cachedUser);
  assert.match(state.errors[0], /Cannot reach the server/);
});

test('server error preserves the cached session', async () => {
  const { state, options } = setup();
  options.profileRequest = async () => {
    throw { response: { status: 503 } };
  };

  const result = await restoreSession(options);

  assert.equal(result, 'unverified');
  assert.equal(state.cleared, false);
  assert.deepEqual(state.user, options.cachedUser);
  assert.match(state.errors[0], /temporarily unavailable/);
});
