// VERIFIES THAT THE REAL APP USES THE ORIGIN POLICY CORRECTLY..
import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import app from '../src/app.js';

const execFileAsync = promisify(execFile);

test('app.js wiring (test env): /health denies credentialed CORS to hostile origins', async (t) => {
    // START REAL EXPRESS APP
    const server = await new Promise((resolve, reject) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
        instance.once('error', reject);
    });

    // REGISTER GUARANTEED CLEANUP --> BEFORE MAKING REQUESTS
    t.after(() => new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
    }));

    // EXTRACT PORT
    const address = server.address();
    assert.ok(address && typeof address === 'object', 'Expected server address object');

    const baseUrl = `http://127.0.0.1:${address.port}`;

    // HIT REAL /health ROUTE WITH A HOSTILE ORIGIN HEADER
    const response = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://attacker.example' },
    });

    // VERIFY SERVER RESPONSE
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
});

test('app.js wiring (prod child process): /health enforces strict production CORS', async () => {
    // INLINE MODULE SCRIPT --> EXECUTED IN A SEPARATE NODE PROCESS 
    // NODE_ENV=production
    const inlineScript = `
        import assert from 'node:assert/strict';
        import app from './src/app.js';

        const server = await new Promise((resolve, reject) => {
            const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
            instance.once('error', reject);
        });

        try {
            const { port } = server.address();
            const baseUrl = \`http://127.0.0.1:\${port}\`;

            // 1. Hostile origin must get 200 on /health with NO CORS headers
            const hostileRes = await fetch(\`\${baseUrl}/health\`, {
                headers: { Origin: 'https://attacker.example' },
            });
            assert.equal(hostileRes.status, 200);
            assert.equal(hostileRes.headers.get('access-control-allow-origin'), null);
            assert.equal(hostileRes.headers.get('access-control-allow-credentials'), null);

            // 2. Localhost dev origin must ALSO be rejected in production!
            const devRes = await fetch(\`\${baseUrl}/health\`, {
                headers: { Origin: 'http://localhost:5173' },
            });
            assert.equal(devRes.status, 200);
            assert.equal(devRes.headers.get('access-control-allow-origin'), null);
            assert.equal(devRes.headers.get('access-control-allow-credentials'), null);

            // 3. Configured production frontend gets exact ACAO + credentials: true
            const prodRes = await fetch(\`\${baseUrl}/health\`, {
                headers: { Origin: 'https://orbistore.netlify.app' },
            });
            assert.equal(prodRes.status, 200);
            assert.equal(
                prodRes.headers.get('access-control-allow-origin'),
                'https://orbistore.netlify.app'
            );
            assert.equal(
                prodRes.headers.get('access-control-allow-credentials'),
                'true'
            );
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    `;

    // SPWAN NODE PROCESS + PROD ENV VARIABLES
    await execFileAsync(
        process.execPath,
        ['--input-type=module', '-e', inlineScript],
        {
            cwd: process.cwd(),
            timeout: 10_000,
            env: {
                ...process.env,
                NODE_ENV: 'production',
                CLIENT_URL: 'https://orbistore.netlify.app',
                RATE_LIMIT_STORE: 'mongo',
                // Include any required production env vars validated by src/config/env.js:
                DATABASE_URL: process.env.DATABASE_URL ?? 'mongodb://127.0.0.1:27017/orbistore_test',
                JWT_SECRET: process.env.JWT_SECRET ?? 'prod-test-secret-minimum-32-chars-long',
                STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? 'sk_test_placeholder',
                STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_test_placeholder',
            },
        }
    );
});