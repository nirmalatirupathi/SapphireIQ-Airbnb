import request from 'supertest';
import app from '../app.js';

describe('runtime foundation', () => {
  test('health endpoint returns live status', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      service: 'sapphireiq-stays-server',
    });
  });

  test('readiness endpoint reports disconnected database', async () => {
    const response = await request(app).get('/ready');

    expect(response.status).toBe(503);
    expect(response.body.status).toBe('not_ready');
    expect(response.body.database).toBe('disconnected');
  });

  test('unknown routes use the JSON 404 handler', async () => {
    const response = await request(app).get('/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });
});
