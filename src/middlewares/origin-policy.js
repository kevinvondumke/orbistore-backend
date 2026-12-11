import cors from 'cors';
import { ForbiddenError } from '../utils/errors.js';

// ADDITIONAL LOCAL ORIGINS --> ALLOWED OUTSIDE PROD
export const DEVELOPMENT_ORIGINS = Object.freeze([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
]);

// A SERIALIZED ORIGIN HAS NO --> CREDENTIALS, PATH, QUERY OR FRAGMENT.
// CHECKING WHETHER A VAL --> IS A VALID SERIAL HTTPS ORIGIN
function isExactOrigin(value) {
    if (typeof value !== 'string') {
        return false;
    }

    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol)
            && !url.username
            && !url.password
            && url.origin === value;
    } catch {
        return false;
    }
}

// CREATE TRUSTED-ORIGIN SET AND MIDDLEWARE
export function createOriginPolicy({ NODE_ENV, CLIENT_URL }) {
    if (!isExactOrigin(CLIENT_URL)) {
        throw new Error('CLIENT_URL must be an exact HTTP(S) origin');
    }

    const production = NODE_ENV === 'production';
    const allowed = new Set([CLIENT_URL, ...(production ? [] : DEVELOPMENT_ORIGINS)]);

    // EXACT MEMBER CHECKING --> ALLOWED ORIGINS
    const isAllowed = origin => isExactOrigin(origin) && allowed.has(origin);

    // CORS PERMISSION -->HEADERS
    const corsMiddleware = cors({        
        // RETURNS NO CORS PERMISSION FOR AN UNTRUSTED OR MISSING ORIGIN
        origin: (origin, callback) => callback(null, isAllowed(origin)),
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant', 'x-tenant-id'],
    });

    /** @type {import('express').RequestHandler} */
    // REJECTS UNTRUSTED BROWSR-FACING MUTATIONS
    const requireTrustedOrigin = (req, res, next) => {
        // SKIP SAFE METHODS
        if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            return next();
        }

        const origin = req.get('origin');
        // MISSING ORIGIN -> ALLOWED IN DEV, REJECTED IN PROD
        if (!production && origin === undefined) {
            return next();
        }
        // OTHER METHODS --> REJECT WITH 403 FORBIDDEN
        if (!isAllowed(origin)) {
            return next(new ForbiddenError('Untrusted request origin'));
        }

        next();
    };

    return {
        corsMiddleware,
        requireTrustedOrigin
    };
}
