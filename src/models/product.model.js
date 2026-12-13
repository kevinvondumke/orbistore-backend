import mongoose from 'mongoose';
import { dollarsToMinor } from '../utils/money.js';

const productSchema = new mongoose.Schema({
    tenantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
        index: true
    },
    categoryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
        default: null
    },
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50
    },
    slug: {
        type: String,
        required: true,
        maxLength: 50,
        trim: true,
        match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        lowercase: true
    },
    sku: {
        type: String,
        maxLength: 50,
        minlength: 1,
        trim: true
    },
    description: {
        type: String,
        maxLength: 10000,
        minlength: 1,
        trim: true
    },
    price: {
        type: Number,
        required: true,
        min: 0,
        validate: value => {
            try {
                dollarsToMinor(value);
                return true;
            } catch {
                return false;
            }
        }
    },
    compareAtPrice: {
        type: Number,
        min: 0,
        validate: value => {
            try {
                dollarsToMinor(value);
                return true;
            } catch {
                return false;
            }
        }
    },
    currency: {
        type: String,
        default: 'USD',
        uppercase: true
    },
    pricingVersion: {
        type: Number,
        default: 1
    },
    stock: {
        type: Number,
        default: 0,
        min: 0,
        max: 1_000_000,
        validate: Number.isSafeInteger
    },
    images: [{ type: String }],
    isActive: {
        type: Boolean,
        default: true,
        index: true
    },
    tags: {
        type: [{
            type: String,
            trim: true,
            minlength: 1,
            maxlength: 50
        }],
        default: [],
        validate: {
            validator: tags => tags.length <= 20,
            message: 'A product can have at most 20 tags'
        }
    },
}, { timestamps: true });

// INDEXES
productSchema.index(
    { tenantId: 1, slug: 1 },
    { unique: true }
);
productSchema.index(
    { tenantId: 1, sku: 1 },
    { unique: true, partialFilterExpression: { sku: { $type: 'string' } } }
);
productSchema.index(
    { tenantId: 1, isActive: 1, price: 1 }
);
productSchema.index(
    { tenantId: 1, name: 'text', description: 'text' }
);

export default mongoose.model('Product', productSchema);