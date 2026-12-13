import assert from 'node:assert/strict';
import { test } from 'node:test';
import Product from '../src/models/product.model.js';

const validProduct = {
    tenantId: '507f1f77bcf86cd799439011',
    name: 'Green Tea',
    slug: 'green-tea',
    price: 1.25,
};

test('model permits omitted optional product fields', async () => {
    const product = new Product(validProduct);
    await product.validate();
    assert.deepEqual(product.tags, []);
});

test('model enforces slug, optional string, and tag constraints', async () => {
    const invalidProducts = [
        { ...validProduct, slug: 'green_tea' },
        { ...validProduct, sku: '  ' },
        { ...validProduct, description: '  ' },
        { ...validProduct, tags: ['  '] },
        { ...validProduct, tags: Array(21).fill('tag') },
    ];

    for (const values of invalidProducts) {
        await assert.rejects(new Product(values).validate());
    }
});
