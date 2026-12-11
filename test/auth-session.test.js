import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import User from '../src/models/user.model.js';
import { signToken } from '../src/services/jwt.service.js';

test('session endpoint authenticates the cookie and exposes only public user fields', async t => {
    const user = {
        _id: '507f1f77bcf86cd799439011', name: 'Session Tester', email: 'test@example.test',
        role: 'merchant', tenantId: '507f1f77bcf86cd799439012', tenantRole: 'owner',
        password: 'must-not-leak', address: { street: 'private' },
    };
    t.mock.method(User, 'findById', id => {
        assert.equal(id, user._id);
        return { select: async () => user };
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = `http://127.0.0.1:${server.address().port}/api/auth/me`;
    const anonymous = await fetch(url);
    assert.equal(anonymous.status, 401);
    const invalid = await fetch(url, { headers: { Cookie: 'auth_token=invalid' } });
    assert.equal(invalid.status, 401);
    const token = signToken({ id: user._id });
    const response = await fetch(url, { headers: { Cookie: `auth_token=${token}` } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { user: {
        id: user._id, name: user.name, email: user.email,
        role: user.role, tenantId: user.tenantId, tenantRole: user.tenantRole,
    } });
});
