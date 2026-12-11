import User from '../models/user.model.js';
import { comparePassword } from '../services/auth.service.js';
import { signToken } from '../services/jwt.service.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';
import { COOKIE_NAME, getAuthCookieOptions, getClearCookieOptions } from '../utils/cookies.js';

/**
 * @typedef {import('zod').infer<typeof import('../schemas/auth.schema.js').registerSchema>} RegisterBody
 * @typedef {import('zod').infer<typeof import('../schemas/auth.schema.js').loginSchema>} LoginBody
 */

// REGISTER NEW USER AND GENERATE JWT TOKEN
/**
 * @type {import('express').RequestHandler<{}, any, RegisterBody>}
 */
export const register = async (req, res, next) => {
    try {
        const {
            name,
            email,
            password,
            avatarUrl
        } = req.body;

        // VERIFY IF USER ALREADY EXISTS
        const userCheck = await User.findOne({ email });
        if (userCheck) {
            throw new ConflictError('Email already exists.');
        }

        // CREATE NEW USER | PRE-SAVE HOOK WILL AUTO HASH PASSWORD (user.model.js)
        const user = await User.create({
            name,
            email,
            password,
            avatarUrl: avatarUrl ?? '',
            role: 'shopper',
            tenantId: req.tenantId || null
        });

        res.cookie(
            COOKIE_NAME,
            signToken({ id: user._id, email: user.email }),
            getAuthCookieOptions()
        );

        return res.status(201).json({
            user: {
                id: user._id,
                email: user.email,
                name: user.name,
                role: user.role,
                tenantId: user.tenantId,
                tenantRole: user.tenantRole,
                avatarUrl: user.avatarUrl,
            },
        });
    } catch (error) {
        next(error);
    }
};

// LOGIN USER AND GENERATE JWT TOKEN
/**
 * @type {import('express').RequestHandler<{}, any, LoginBody>}
 */
export const login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        // VERIFY USER EXISTS AND PASSWORD MATCHES
        const user = await User.findOne({ email }).select('+password');
        if (!user) {
            throw new UnauthorizedError('Invalid login credentials');
        }
        const passMatch = await comparePassword(password, user.password);
        if (!passMatch) {
            throw new UnauthorizedError('Invalid login credentials');
        }

        // SIGN JWT TOKEN
        const token = signToken({
            id: user._id,
            email: user.email,
        });

        // SET AUTH COOKIE WITH USER JWT TOKEN AND INFO
        res.cookie(COOKIE_NAME, token, getAuthCookieOptions());
        return res.json({
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                tenantId: user.tenantId,
                tenantRole: user.tenantRole,
                avatarUrl: user.avatarUrl,
            }
        });
    } catch (error) {
        next(error);
    }
};

// RESTORE PUBLIC USER STATE FROM THE AUTHENTICATED COOKIE
/** @type {import('express').RequestHandler} */
export function getSession(req, res) {
    const user = req.user;
    res.set('Cache-Control', 'no-store');
    return res.json({ user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenantId,
        tenantRole: user.tenantRole,
        avatarUrl: user.avatarUrl,
    } });
}

// LOGOUT USER BY CLEARING TOKEN COOKIE
/**
 * @type {import('express').RequestHandler}
 */
export async function logout(req, res, next) {
    try {
        res.clearCookie(COOKIE_NAME, getClearCookieOptions());
        return res.json({ message: 'Logged out successfully' });
    } catch (error) {
        next(error);
    }
}
