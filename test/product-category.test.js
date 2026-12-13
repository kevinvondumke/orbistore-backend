import assert from 'node:assert/strict';
import { test } from 'node:test';
import Category from '../src/models/category.model.js';
import Product from '../src/models/product.model.js';
import { createProduct, updateProduct } from '../src/controllers/product.controller.js';
import { BadRequestError } from '../src/utils/errors.js';

const categoryId = '507f1f77bcf86cd799439011';
const productId = '507f191e810c19729de860ea';
const tenantId = '507f1f77bcf86cd799439012';

test('creation rejects categories outside the target tenant', async t => {
    const lookup = t.mock.method(Category, 'findOne', async query => {
        assert.deepEqual(query, { _id: categoryId, tenantId });
        return null;
    });
    const creation = t.mock.method(Product, 'create', async () => {
        assert.fail('Products must not be created with a category from another tenant');
    });
    const errors = [];

    await createProduct(
        { user: { role: 'merchant', tenantId }, body: { categoryId } },
        { status() { return this; }, json() { assert.fail('Creation must fail'); } },
        error => errors.push(error),
    );

    assert.equal(lookup.mock.callCount(), 1);
    assert.equal(creation.mock.callCount(), 0);
    assert.ok(errors[0] instanceof BadRequestError);
});

test('updates validate a category against the matched product tenant', async t => {
    const productLookup = t.mock.method(Product, 'findOne', async query => {
        assert.deepEqual(query, { _id: productId });
        return { tenantId };
    });
    const categoryLookup = t.mock.method(Category, 'findOne', async query => {
        assert.deepEqual(query, { _id: categoryId, tenantId });
        return null;
    });
    const update = t.mock.method(Product, 'findOneAndUpdate', async () => {
        assert.fail('Products must not be updated with a category from another tenant');
    });
    const errors = [];

    await updateProduct(
        { params: { id: productId }, user: { role: 'admin' }, body: { categoryId } },
        { json() { assert.fail('Update must fail'); } },
        error => errors.push(error),
    );

    assert.equal(productLookup.mock.callCount(), 1);
    assert.equal(categoryLookup.mock.callCount(), 1);
    assert.equal(update.mock.callCount(), 0);
    assert.ok(errors[0] instanceof BadRequestError);
});
