import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';

describe('MongoDB readiness', () => {
  test('readiness reports connected database', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      mongoose.Connection.prototype,
      'readyState'
    );
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => 1,
    });

    const response = await request(app).get('/ready');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ready');
    expect(response.body.database).toBe('connected');

    if (descriptor) {
      delete mongoose.connection.readyState;
      Object.defineProperty(mongoose.connection, 'readyState', descriptor);
    } else {
      delete mongoose.connection.readyState;
    }
  });

  test('registration endpoint validates required fields before database work', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Please enter all fields');
  });
});
