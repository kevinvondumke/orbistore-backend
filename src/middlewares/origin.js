import { env } from '../config/env.js';
import { createOriginPolicy } from './origin-policy.js';

export const { corsMiddleware, requireTrustedOrigin } = createOriginPolicy(env);
