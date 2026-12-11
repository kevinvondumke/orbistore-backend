import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createOriginPolicy, DEVELOPMENT_ORIGINS } from '../src/middlewares/origin-policy.js';

const FRONTEND = 'https://orbistore.netlify.app';

async function createTestServer(t, mode) {
    const app = express();
    const policy = createOriginPolicy({ NODE_ENV: mode, CLIENT_URL: FRONTEND });
    const mutation = t.mock.fn();

    app.use(policy.corsMiddleware);
    app.use(policy.requireTrustedOrigin);

    app.get('/read', (req, res) => res.json({ ok: true }));
    app.post('/mutation', (req, res) => { mutation(); res.json({ ok: true }); });
    app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ error: err.message }));
   
    const server = app.listen(0, '127.0.0.1');
    
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    
    // CLOSE SERVER AFTER TEST
    t.after(() => new Promise(resolve => server.close(resolve)));
    
    return {
        mutation,
        request: (method, origin, headers = {}) => fetch(
            'http://127.0.0.1:' + server.address().port + (method === 'GET' ? '/read' : '/mutation'),
            { method, headers: { ...(origin === undefined ? {} : { Origin: origin }), ...headers } }),
    };
}

function assertNoPermission(response) {
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
}

for (const mode of ['production', 'development']) {
    test(mode + ': configured frontend can read responses', async t => {
        const { request, mutation } = await createTestServer(t, mode);
        
        // GET READ PERMISSION
        const get = await request('GET', FRONTEND);
        assert.equal(get.status, 200);
        assert.deepEqual(await get.json(), { ok: true });
        assert.equal(get.headers.get('access-control-allow-origin'), FRONTEND);
        assert.equal(get.headers.get('access-control-allow-credentials'), 'true');
        assert.equal(mutation.mock.callCount(), 0);
    });
    test(mode + ': configured frontend preflight, and POST succeed', async t => {
        const { request, mutation } = await createTestServer(t, mode);
        
        // OPTIONS PREFLIGHT
        const response = await request('OPTIONS', FRONTEND, {
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type',
        });

        assert.equal(response.status, 204);
        assert.equal(response.headers.get('access-control-allow-origin'), FRONTEND);
        assert.equal(response.headers.get('access-control-allow-credentials'), 'true');

        assert.ok(response.headers.get('access-control-allow-methods').split(',').includes('POST'));
        assert.ok(response.headers.get('access-control-allow-headers').toLowerCase().split(',').includes('content-type'));

        assert.equal(mutation.mock.callCount(), 0);

        // POST MUTATION
        const post = await request('POST', FRONTEND);
        assert.equal(post.status, 200);
        assert.equal(post.headers.get('access-control-allow-origin'), FRONTEND);
        assert.equal(post.headers.get('access-control-allow-credentials'), 'true');
        assert.equal(mutation.mock.callCount(), 1);
    });
    // PROVES BOTH NO CORS PERMISSION AND POST REJECTION <-- BEFORE MUTATION HANDLER RUNS
    test(mode + ': hostile origins get no CORS permission and cannot mutate', async t => {
        const { request, mutation } = await createTestServer(t, mode);

        for (const origin of [
            'https://attacker.example', 'https://localhost.attacker.example',
            'https://127.0.0.1.attacker.example', FRONTEND + '.attacker.example',
            FRONTEND + '/store/grandlatte', 'null', 'not-a-url',
            'http://localhost:9999', 'http://grandlatte.localhost:5173',
        ]) {
            const preflight = await request('OPTIONS', origin, { 'Access-Control-Request-Method': 'POST' });
            assertNoPermission(preflight);
            const read = await request('GET', origin);
            assert.equal(read.status, 200);
            assertNoPermission(read);
            const post = await request('POST', origin);
            assert.equal(post.status, 403);
            assertNoPermission(post);
        }

        assert.equal(mutation.mock.callCount(), 0);
    });
    test(mode + ': missing Origin has distinct read/mutation rules', async t => {
        const { request, mutation } = await createTestServer(t, mode);

        const read = await request('GET');
        assert.equal(read.status, 200);
        assertNoPermission(read);

        const post = await request('POST');
        assertNoPermission(post);
        assert.equal(post.status, mode === 'production' ? 403 : 200);

        assert.equal(mutation.mock.callCount(), mode === 'production' ? 0 : 1);
    });
    test(mode + ': exact development origins are environment-scoped', async t => {
        const { request, mutation } = await createTestServer(t, mode);

        for (const origin of DEVELOPMENT_ORIGINS) {
            const response = await request('POST', origin);
            assert.equal(response.status, mode === 'production' ? 403 : 200);

            if (mode === 'production') {
                assertNoPermission(response);
            }
            else {
                assert.equal(response.headers.get('access-control-allow-origin'), origin);
                assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
            }
        }

        assert.equal(mutation.mock.callCount(), mode === 'production' ? 0 : DEVELOPMENT_ORIGINS.length);
    });
}

test('preflight does not advertise unsupported methods or headers', async t => {
    const { request, mutation } = await createTestServer(t, 'production');

    const response = await request('OPTIONS', FRONTEND, {
        'Access-Control-Request-Method': 'TRACE', 'Access-Control-Request-Headers': 'x-unapproved',
    });
    assert.ok(!response.headers.get('access-control-allow-methods').split(',').includes('TRACE'));
    assert.ok(!response.headers.get('access-control-allow-headers').toLowerCase().includes('x-unapproved'));
    
    assert.equal(mutation.mock.callCount(), 0);
});
