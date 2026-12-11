import { Router } from 'express';
import { register, login, logout, getSession } from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authRateLimiter, registerRateLimiter } from '../middlewares/rate-limit.js';
import { validateRequest } from '../middlewares/validate.js';
import { registerSchema, loginSchema } from '../schemas/auth.schema.js';

const router = Router();

router.get('/me', authenticate, getSession);

// REGISTER ROUTE
router.post('/register', registerRateLimiter, validateRequest(registerSchema), register);

// LOGIN ROUTE
router.post('/login', authRateLimiter, validateRequest(loginSchema), login);

// LOGOUT ROUTE
router.post('/logout', logout);

export default router;
