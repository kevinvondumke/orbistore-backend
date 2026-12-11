// Isolated ORB-004 lab. Never imports server.js or reads a remote database URI.
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const [certPath, keyPath, ...flags] = process.argv.slice(2);
if (!certPath || !keyPath) {
    throw new Error('Usage: node scripts/origin-browser-lab.js <cert.pem> <key.pem> [--same-site] [--lax] [--smoke]');
}
const tls = { cert: readFileSync(certPath), key: readFileSync(keyPath) };
const frontendHost = flags.includes('--same-site') ? 'ui.orb-api.test' : 'orb-ui.test';
const frontend = `https://${frontendHost}:5443`;
const apiOrigin = 'https://orb-api.test:4443';
const hostile = 'https://orb-hostile.test:5444';
const servers = [];
let database;
let closing = false;

async function close() {
    if (closing) return;
    closing = true;
    for (const server of servers) server.closeAllConnections();
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    await mongoose.disconnect();
    await database?.stop();
}

async function listen(port, handler) {
    const server = https.createServer(tls, handler);
    servers.push(server);
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
    });
}

try {
    database = await MongoMemoryServer.create();
    // Override every app credential/config value before importing application modules.
    Object.assign(process.env, {
        NODE_ENV: 'production', PORT: '4443', DATABASE_URL: database.getUri('orb004_lab'),
        CLIENT_URL: frontend, COOKIE_SAME_SITE: flags.includes('--lax') ? 'lax' : 'none',
        JWT_SECRET: randomBytes(48).toString('hex'), JWT_EXPIRES_IN_SECONDS: '3600',
        RATE_LIMIT_STORE: 'mongo', TRUST_PROXY: '', RESERVATION_MINUTES: '30',
        STRIPE_SECRET_KEY: 'sk_test_lab_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_lab_placeholder',
        CLOUDINARY_CLOUD_NAME: 'lab', CLOUDINARY_API_KEY: 'lab', CLOUDINARY_API_SECRET: 'lab',
    });
    const { default: app } = await import('../src/app.js');
    const { default: User } = await import('../src/models/user.model.js');
    const { default: Tenant } = await import('../src/models/tenant.model.js');
    const { default: Product } = await import('../src/models/product.model.js');
    // Product reads populate categoryId even when this fixture has no category.
    const { default: Category } = await import('../src/models/category.model.js');
    const { default: RateLimit } = await import('../src/models/rate-limit.model.js');
    await mongoose.connect(process.env.DATABASE_URL);
    await Promise.all([User.init(), Tenant.init(), Product.init(), Category.init(), RateLimit.init()]);
    const owner = await User.create({
        name: 'ORB004 Test Owner', email: 'owner@orb004.test', password: 'LabOnly-Password123!',
        role: 'merchant', tenantRole: 'owner',
    });
    const tenant = await Tenant.create({
        shopName: 'ORB004 Test Store', subdomain: 'orb004', customDomain: 'orb-api.test', ownerId: owner._id,
    });
    owner.tenantId = tenant._id;
    await owner.save();
    const product = await Product.create({
        tenantId: tenant._id, name: 'Lab Coffee', slug: 'lab-coffee', price: 10, stock: 5,
        description: 'ORB004 baseline', images: [],
    });
    // Exercise the same populated read as the controller before announcing readiness.
    await Product.findById(product._id).populate('categoryId', 'name slug').orFail();
    const page = (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>ORB-004 local lab</title>
            <h1>ORB-004 local browser lab</h1><p>Use DevTools Console and Network. This is disposable test data.</p>
            <p>API: ${apiOrigin}/api — trusted UI: ${frontend}</p>
            <p>Login: owner@orb004.test / LabOnly-Password123!</p>
            <p>Product: ${product._id} — baseline description: ORB004 baseline</p>
            <p>Cookie SameSite=${process.env.COOKIE_SAME_SITE}; Secure; HttpOnly. Cookie values must not be shared.</p></html>`);
    };
    await listen(4443, (req, res) => req.url === '/__lab' ? page(req, res) : app(req, res));
    await listen(5443, page);
    await listen(5444, page);
    console.log(`Trusted page: ${frontend}\nHostile page: ${hostile}\nAPI: ${apiOrigin}\nProduct: ${product._id}`);
    console.log('Only ephemeral local MongoDB is in use. Ctrl+C stops the lab and removes its data.');
    process.once('SIGINT', () => { void close(); });
    process.once('SIGTERM', () => { void close(); });

    if (flags.includes('--smoke')) {
        const { smokeLab } = await import('./origin-lab-smoke.js');
        const ca = process.env.ORB_LAB_CA_FILE ? readFileSync(process.env.ORB_LAB_CA_FILE) : tls.cert;
        await smokeLab({ apiOrigin, frontend, hostile, productId: product._id.toString(), cert: ca });
        await close();
    }
} catch (error) {
    await close();
    throw error;
}
