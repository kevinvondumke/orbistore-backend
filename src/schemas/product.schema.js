import { z } from 'zod';
import { objectIdSchema } from './order.schema.js';
import { dollarsToMinor } from '../utils/money.js';

const priceSchema = z.number().refine(
    value => {
        try {
            dollarsToMinor(value);
            return true;
        } catch {
            return false;
        }
    }, 'Price must be non-negative USD with at most two decimal places'
);

const slugSchema = z.string().trim().min(1).max(50).regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must be lowercase, alphanumeric, and may contain hyphens'
);

const productSchema = z.strictObject({
    name: z.string().trim().min(1).max(50),
    slug: slugSchema,
    description: z.string().trim().min(1).max(10000).optional(),
    price: priceSchema,
    compareAtPrice: priceSchema.optional(),
    categoryId: objectIdSchema.optional(),
    stock: z.number().int().min(0).max(1_000_000),
    images: z.array(z.url().refine(url => /^https?:/.test(url), 'Use HTTP(S) URLs')).max(20),
    sku: z.string().trim().min(1).max(50).optional(),
    isActive: z.boolean().optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
});
export const createProductSchema = productSchema.extend({ stock: productSchema.shape.stock.default(0), images: productSchema.shape.images.default([]) });
export const updateProductSchema = productSchema.partial().refine(value => Object.keys(value).length > 0, 'Supply at least one field');
