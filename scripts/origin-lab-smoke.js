import https from 'node:https';
import assert from 'node:assert/strict';

// HTTPS transport checks only: Node does not enforce browser cookie/CORS rules.
export async function smokeLab({ apiOrigin, frontend, hostile, productId, cert }) {
    const request = (path, method = 'GET', headers = {}, body) => new Promise((resolve, reject) => {
        const req = https.request(new URL(path, apiOrigin), {
            method, headers, ca: cert, agent: false,
            lookup: (_host, options, callback) => callback(null, options.all ? [{ address: '127.0.0.1', family: 4 }] : '127.0.0.1', 4),
        }, res => {
            let text = '';
            res.on('data', chunk => { text += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
        });
        req.on('error', reject);
        req.end(body);
    });
    const login = await request('/api/auth/login', 'POST', {
        Origin: frontend, 'Content-Type': 'application/json',
    }, JSON.stringify({ email: 'owner@orb004.test', password: 'LabOnly-Password123!' }));
    assert.equal(login.status, 200);
    assert.equal(login.headers['access-control-allow-origin'], frontend);
    const setCookie = login.headers['set-cookie'][0];
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, new RegExp(`SameSite=${process.env.COOKIE_SAME_SITE}`, 'i'));
    assert.doesNotMatch(setCookie, /Domain=/i);
    const Cookie = setCookie.split(';')[0];
    assert.equal((await request('/api/auth/me', 'GET', { Cookie, Origin: frontend })).status, 200);
    assert.equal((await request('/api/auth/me')).status, 401);
    const path = `/api/products/${productId}`;
    const trusted = await request(path, 'PUT', { Cookie, Origin: frontend, 'Content-Type': 'application/json' }, JSON.stringify({ description: 'trusted update' }));
    assert.equal(trusted.status, 200);
    const rejected = await request(path, 'PUT', { Cookie, Origin: hostile, 'Content-Type': 'application/json' }, JSON.stringify({ description: 'hostile update' }));
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers['access-control-allow-origin'], undefined);
    assert.equal(JSON.parse((await request(path)).text).description, 'trusted update');
    assert.equal((await request('/api/auth/logout', 'POST', { Cookie })).status, 403);
    assert.equal((await request('/api/auth/logout', 'POST', { Cookie, Origin: hostile })).status, 403);
    assert.equal((await request('/api/auth/logout', 'POST', { Cookie, Origin: frontend })).status, 200);
    console.log('PASS: HTTPS login, cookie attributes, session, persisted update, hostile/missing-Origin rejection, logout. Browser policy still requires manual verification.');
}
