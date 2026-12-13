import assert from 'node:assert/strict';
import { test } from 'node:test';
import Product from '../src/models/product.model.js';
import { getMyProducts } from '../src/controllers/product.controller.js';

test('merchant product listing returns an empty array when no products exist', async t => {
    const tenantId = '507f1f77bcf86cd799439011';
    const find = t.mock.method(Product, 'find', async query => {
        assert.deepEqual(query, { tenantId });
        return [];
    });
    const responses = [];
    const errors = [];

    await getMyProducts(
        { user: { tenantId } },
        { json(body) { responses.push(body); } },
        error => errors.push(error),
    );

    assert.equal(find.mock.callCount(), 1);
    assert.deepEqual(responses, [[]]);
    assert.deepEqual(errors, []);
});
