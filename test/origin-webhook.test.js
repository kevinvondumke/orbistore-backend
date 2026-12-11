import './setup.js';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('production webhook accepts a signed raw body without Origin and rejects missing/tampered signatures', async () => {
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict';
        import app from './src/app.js';
        import { stripe } from './src/services/stripe.service.js';
        import { env } from './src/config/env.js';
        const server = app.listen(0, '127.0.0.1');
        await new Promise(resolve => server.once('listening', resolve));
        try {
            const url = 'http://127.0.0.1:' + server.address().port + '/api/payments/webhook';
            // An irrelevant, signed event tests verification without touching MongoDB or Stripe APIs.
            const body = JSON.stringify({ id: 'evt_lab', type: 'customer.created', data: { object: {} } });
            const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: env.STRIPE_WEBHOOK_SECRET });
            const send = (payload, sig) => fetch(url, {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...(sig ? { 'Stripe-Signature': sig } : {}) }, body: payload,
            });
            const valid = await send(body, signature);
            assert.equal(valid.status, 200);
            assert.deepEqual(await valid.json(), { received: true });
            assert.equal((await send(body)).status, 400);
            assert.equal((await send(body + ' ', signature)).status, 400);
        } finally { await new Promise(resolve => server.close(resolve)); }
    `], {
        cwd: new URL('..', import.meta.url), timeout: 10000,
        env: { ...process.env, NODE_ENV: 'production', CLIENT_URL: 'https://orbistore.netlify.app', RATE_LIMIT_STORE: 'mongo' },
    });
});
