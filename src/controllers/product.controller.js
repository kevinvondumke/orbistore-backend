import Product from '../models/product.model.js';
import Category from '../models/category.model.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

// GET ALL PRODUCTS (PUBLIC) + PAGINATION | (SCOPED TO CURRENT TENANT)
/** @type {import('express').RequestHandler} */
export const getProducts = async (req, res, next) => {
    try {
        const query = { isActive: true };
        if (req.tenantId) {
            query.tenantId = req.tenantId;
        }

        const products = await Product.find(query)
            .populate('categoryId', 'name slug')
            .sort({ createdAt: -1 });

        return res.json(products);
    } catch (error) {
        next(error);
    }
};

// GET MY PRODUCTS (MERCHANT ONLY)
/** @type {import('express').RequestHandler} */
export const getMyProducts = async (req, res, next) => {
    try {
        const query = { tenantId: req.user.tenantId };
        const products = await Product.find(query);

        return res.json(products);
    } catch (error) {
        next(error);
    }
};


// GET SINGLE PRODUCT (PUBLIC)
/** @type {import('express').RequestHandler} */
export const getProduct = async (req, res, next) => {
    try {
        const query = { _id: req.params.id };
        if (req.tenantId) {
            query.tenantId = req.tenantId;
        }

        const product = await Product.findOne(query)
            .populate('categoryId', 'name slug');
        if (!product) throw new NotFoundError('Product not found in this store.');

        return res.json(product);
    } catch (error) {
        next(error);
    }
};

// CREATE PRODUCT (MERCHAN || ADMIN)
/** @type {import('express').RequestHandler} */
export const createProduct = async (req, res, next) => {
    try {
        const tenantId = req.user.role === 'admin' ? req.tenantId : req.user.tenantId;

        if (!tenantId) {
            throw new BadRequestError('A target store is required to create products.');
        }

        const categoryId = req.body.categoryId;
        if (categoryId) {
            const category = await Category.findOne({ _id: categoryId, tenantId });
            if (!category) {
                throw new BadRequestError('Invalid category ID for this store.');
            }
        }

        const product = await Product.create({ ...req.body, tenantId });
        return res.status(201).json(product);
    } catch (error) {
        next(error);
    }
};

// UPDATE PRODUCT (ADMIN ONLY) + VALIDATE ID
/** @type {import('express').RequestHandler} */
export const updateProduct = async (req, res, next) => {
    try {
        const query = { _id: req.params.id };
        if (req.user && req.user.role !== 'admin') {
            query.tenantId = req.user.tenantId;
        }

        const categoryId = req.body.categoryId;
        if (categoryId) {
            const existingProduct = await Product.findOne(query);
            if (!existingProduct) throw new NotFoundError('Product not found or unathorized.');

            const category = await Category.findOne({ _id: categoryId, tenantId: existingProduct.tenantId });
            if (!category) {
                throw new BadRequestError('Invalid category ID for this store.');
            }
        }

        const product = await Product.findOneAndUpdate(
            query,
            { $set: req.body },
            { returnDocument: 'after', runValidators: true }
        );

        if (!product) throw new NotFoundError('Product not found or unathorized.');
        return res.json(product);
    } catch (error) {
        next(error);
    }
};

// DELETE PRODUCT (ADMIN ONLY) + VALIDATE ID
/** @type {import('express').RequestHandler} */
export const deleteProduct = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (typeof id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(id)) {
            throw new BadRequestError('Invalid product ID');
        }

        const query = { _id: id };
        if (req.user && req.user.role !== 'admin') {
            query.tenantId = req.user.tenantId;
        }

        const product = await Product.findOneAndDelete(query);
        if (!product) {
            throw new NotFoundError('Product not found or unauthorized');
        }
        return res.json({ message: 'Product Deleted' });
    } catch (error) { return next(error); }
};
