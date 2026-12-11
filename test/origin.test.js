import test from 'node:test';
import assert from 'node:assert/strict';
import { createOriginPolicy } from '../src/middlewares/origin-policy.js';
import { ForbiddenError } from '../src/utils/errors.js';

// CREATE A POLICY + TEST CONFIGURATION -> FAKE REQUEST
function invoke(method, origin, mode = 'development') {
    const { requireTrustedOrigin } = createOriginPolicy({
        NODE_ENV: mode, CLIENT_URL: 'https://orbistore.netlify.app',
    });
    const calls = [];
    requireTrustedOrigin({ method, get: () => origin }, {}, error => calls.push(error));
    assert.equal(calls.length, 1);
    return calls[0];
}

// TEST 'https://attacker.example' ON SAFE METHODS
test('safe methods bypass mutation-origin checks', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
        assert.equal(invoke(method, 'https://attacker.example'), undefined);
    }
});
test('development permits missing Origin and exactly listed local origins', () => {
    for (const origin of [
        undefined,
        'http://localhost:5173',
        'http://127.0.0.1:5173'
    ]) {
        assert.equal(invoke('POST', origin), undefined);
    }
});
test('spoofed hosts and unlisted local subdomains are rejected', () => {
    for (const origin of [
        'https://localhost.attacker.example',
        'https://127.0.0.1.attacker.example',
        'http://grandlatte.localhost:5173'
    ]) {
        assert.ok(invoke('POST', origin) instanceof ForbiddenError);
    }
});
test('production rejects missing Origin', () => {
    assert.ok(invoke('POST', undefined, 'production') instanceof ForbiddenError);
});