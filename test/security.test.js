import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/http/app.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { Router } from '../src/http/router.js';

describe('security controls', () => {
  it('allows the configured request count and resets after the time window', () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
    assert.equal(limiter.allow('client'), true);
    assert.equal(limiter.allow('client'), true);
    assert.equal(limiter.allow('client'), false);
    now = 1000;
    assert.equal(limiter.allow('client'), true);
  });

  describe('HTTP security headers and rate limits', () => {
    const router = new Router();
    router.post('/api/auth/login', () => ({ status: 200, body: { ok: true } }));
    router.post('/api/checkin', () => ({ status: 200, body: { ok: true } }));
    const rateLimits = {
      login: createRateLimiter({ limit: 1, windowMs: 60_000 }),
      checkin: createRateLimiter({ limit: 1, windowMs: 60_000 }),
    };
    const server = createAppServer({ router, rateLimits });
    let baseUrl;

    before(async () => {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => new Promise((resolve) => server.close(resolve)));

    it('sets headers and blocks inline scripts through CSP', async () => {
      const response = await fetch(`${baseUrl}/health`);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
      assert.doesNotMatch(response.headers.get('content-security-policy'), /script-src[^;]*unsafe-inline/);
    });

    it('rate-limits login and check-in independently', async () => {
      for (const path of ['/api/auth/login', '/api/checkin']) {
        assert.equal((await fetch(`${baseUrl}${path}`, { method: 'POST' })).status, 200);
        const limited = await fetch(`${baseUrl}${path}`, { method: 'POST' });
        assert.equal(limited.status, 429);
        assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
      }
    });
  });
});
