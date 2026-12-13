import { Router } from 'express';
import { authenticate, admin, authorize } from '../middlewares/auth.middleware.js';
import { getProducts, getMyProducts, getProduct, createProduct, updateProduct, deleteProduct } from '../controllers/product.controller.js';
import { validateRequest } from '../middlewares/validate.js';
import { createProductSchema, updateProductSchema } from '../schemas/product.schema.js';
import { idParamsSchema, paginationSchema } from '../schemas/common.schema.js';

const router = Router();

router.get('/', validateRequest(paginationSchema, 'query'), getProducts);
router.get('/my-products', authenticate, authorize('merchant'), admin, getMyProducts);
router.get('/:id', validateRequest(idParamsSchema, 'params'), getProduct);
router.post('/', authenticate, admin, validateRequest(createProductSchema), createProduct);
router.put('/:id', authenticate, admin, validateRequest(idParamsSchema, 'params'), validateRequest(updateProductSchema), updateProduct);
router.delete('/:id', authenticate, admin, validateRequest(idParamsSchema, 'params'), deleteProduct);

export default router;