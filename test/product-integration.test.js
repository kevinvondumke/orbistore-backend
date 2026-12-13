import '../test/setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../src/app.js';
import Tenant from '../src/models/tenant.model.js';
import User from '../src/models/user.model.js';
import connectDB from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { signToken } from '../src/services/jwt.service.js';


test('MongoDB disposable instance', { timeout: 180000 }, async t => {
    // MONGODB MEMORY SERVER WITH REPLICA SET AND CONNECT TO IT.
    const replica = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: { version: '8.2.6' },
    });
    const previousDatabaseUrl = env.DATABASE_URL;
    let server;

    t.after(async () => {
        // STEP 9: STOP THE SERVER AND DISCONNECT FROM MONGODB MEMORY SERVER.
        if (server) {
            await new Promise((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve());
            });
        }
        await mongoose.disconnect();
        await replica.stop();
        env.DATABASE_URL = previousDatabaseUrl;
    });

    env.DATABASE_URL = replica.getUri('orbistore_product_integration');
    await connectDB();

    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // MERCHANT #1 AND TENANT #1 SETUP
    const tenantId = new mongoose.Types.ObjectId();
    const merchant = await User.create({
        name: 'Integration Merchant',
        email: 'merchant-product-lifecycle@example.test',
        password: 'TestPass1!',
        role: 'merchant',
        tenantId,
        tenantRole: 'owner',
    });
    await Tenant.create({
        _id: tenantId,
        shopName: 'Product Lifecycle Shop',
        subdomain: 'prod-life-test',
        ownerId: merchant._id,
    });

    // SIGN IN THE MERCHANT AND GET THE AUTH TOKEN.
    let token = signToken({ id: String(merchant._id) });
    const api = (path, options = {}) => fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Cookie: `auth_token=${token}`,
            Origin: env.CLIENT_URL,
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
    });

    // MERCHANT #2 AND TENANT #2 SETUP
    const tenantId2 = new mongoose.Types.ObjectId();
    const merchant2 = await User.create({
        name: 'Integration Merchant Reuse',
        email: 'merchant-product-reuse@example.test',
        password: 'TestPass1!',
        role: 'merchant',
        tenantId: tenantId2,
        tenantRole: 'owner',
    });
    await Tenant.create({
        _id: tenantId2,
        shopName: 'Reuse Shop',
        subdomain: 'prod-reuse-test',
        ownerId: merchant2._id,
    });

    let token2 = signToken({ id: String(merchant2._id) });
    const api2 = (path, options = {}) => fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Cookie: `auth_token=${token2}`,
            Origin: env.CLIENT_URL,
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
    });

    // TEST 1 - PRODUCT LIFECYCLE
    await t.test('merchant can retrieve a product after updating and deactivating it', async () => {
        // GET /API/AUTH/ME AND ASSERT THE USER ROLE AND TENANT ID.
        const sessionResponse = await api('/api/auth/me');
        assert.equal(sessionResponse.status, 200);
        const session = await sessionResponse.json();
        assert.equal(session.user.role, 'merchant');
        assert.equal(String(session.user.tenantId), String(tenantId));

        // CREATE A PRODUCT WITH POST /API/PRODUCTS AND SAVE ITS ID AND TENANT ID.
        const response = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'Integration Test Product',
                slug: 'integration-test-product',
                description: 'This is a product created during integration testing.',
                price: 19.99
            })
        });
        const createdProduct = await response.json();
        assert.equal(response.status, 201);
        assert.equal(String(createdProduct.tenantId), String(tenantId));
        const createdTenantId = createdProduct.tenantId;


        // GET /API/PRODUCTS/:ID AND ASSERT THE PERSISTED FIELDS.
        const getResponse = await api('/api/products/' + createdProduct._id);
        assert.equal(getResponse.status, 200);

        const retrieved_get = await getResponse.json();
        assert.equal(retrieved_get.name, 'Integration Test Product');
        assert.equal(retrieved_get.slug, 'integration-test-product');
        assert.equal(retrieved_get.description, 'This is a product created during integration testing.');
        assert.equal(retrieved_get.price, 19.99);


        // PUT /API/PRODUCTS/:ID WITH THE UPDATED DESCRIPTION AND ISACTIVE: FALSE.
        const expectedDescription = 'Updated description for integration testing.';
        const updatedResponse = await api('/api/products/' + createdProduct._id, {
            method: 'PUT',
            body: JSON.stringify({
                description: expectedDescription,
                isActive: false,
            })
        });
        assert.equal(updatedResponse.status, 200);
        const updatedProduct = await updatedResponse.json();
        assert.equal(updatedProduct.description, expectedDescription);

        // GET /API/PRODUCTS/MY-PRODUCTS AND ASSERT THE PRODUCT, UPDATES, AND UNCHANGED TENANT ID.
        const finalResponse = await api('/api/products/my-products');
        assert.equal(finalResponse.status, 200);

        const products = await finalResponse.json();
        const persisted = products.find(product => product._id === createdProduct._id);
        assert.ok(persisted, 'Merchant catalog must include the deactivated product');
        assert.equal(persisted.description, expectedDescription);
        assert.equal(persisted.isActive, false);
        assert.equal(persisted.tenantId, createdTenantId);
    });

    // TEST 2 - TENANT-SCOPED UNIQUENESS
    await t.test('two products with identical slugs within one tenant rejects with a 409', { timeout: 180000 }, async t => {
        // TWO PRODUCTS WITH IDENTICAL SLUGS WITHIN ONE TENANT. EXPECT 409
        const slug = 'duplicate-slug-test';
        const slugResponse1 = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'First Product',
                slug,
                price: 10.00
            })
        });
        assert.equal(slugResponse1.status, 201);

        const slugResponse2 = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'Second Product',
                slug,
                price: 20.00
            })
        });
        assert.equal(slugResponse2.status, 409);

        // IDENTICAL SKU / DIFFERENT SLUGS WITHIN ONE TENANT. EXPECT 409
        const sku = 'duplicate-sku-test';
        const skuResponse1 = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'First Product',
                slug: 'first-product-slug',
                sku,
                price: 10.00
            })
        });
        assert.equal(skuResponse1.status, 201);

        const skuResponse2 = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'Second Product',
                slug: 'second-product-slug',
                sku,
                price: 20.00
            })
        });
        assert.equal(skuResponse2.status, 409);

        // REUSE BOTH IDENTIFIERS IN ANOTHER TENANT. EXPECT 201        
        const reuseResponse1 = await api2('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'First Product Reuse',
                slug,
                sku,
                price: 10.00
            })
        });
        assert.equal(reuseResponse1.status, 201);
    });

    // TEST 3 - IMMUTABLE OWNERSHIP
    await t.test('user attempts to update tenantId and submit an unauthorized operator to be expected with a 400', { timeout: 180000 }, async t => {
        // ATTEMPT TO UPDATE TENANT ID AND EXPECT 400
        const response = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify({
                name: 'Immutable Test Product',
                slug: 'immutable-test-product',
                description: 'This product is created to test immutable ownership.',
                price: 29.99
            })
        });
        assert.equal(response.status, 201);

        const createdProduct = await response.json();

        const updateResponse = await api('/api/products/' + createdProduct._id, {
            method: 'PUT',
            body: JSON.stringify({
                tenantId: new mongoose.Types.ObjectId(),
            })
        });
        assert.equal(updateResponse.status, 400);

        const secondUpdateResponse = await api('/api/products/' + createdProduct._id, {
            method: 'PUT',
            body: JSON.stringify({
                "$set": { tenantId: new mongoose.Types.ObjectId() }
            })
        });
        assert.equal(secondUpdateResponse.status, 400);

        // VERIFY ORIGINAL OWNERSHIP
        const finalResponse = await api('/api/products/' + createdProduct._id);
        assert.equal(finalResponse.status, 200);

        const retrieved_final = await finalResponse.json();
        assert.equal(String(retrieved_final.tenantId), String(createdProduct.tenantId));
        assert.equal(retrieved_final.name, createdProduct.name);
        assert.equal(retrieved_final.slug, createdProduct.slug);
        assert.equal(retrieved_final.description, createdProduct.description);
        assert.equal(retrieved_final.price, createdProduct.price);
        assert.equal(retrieved_final.isActive, createdProduct.isActive);
    });
});
