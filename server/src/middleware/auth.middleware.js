import { z } from 'zod';
import { AppError } from '../utils/app-error.js';
import { verifyJwt } from '../utils/jwt.js';

const uuidSchema = z.string().uuid();

/**
 * Verify the Bearer JWT and populate req.user with server-verified identity fields.
 * Role claims inside the token are intentionally ignored; authorization is always loaded from PostgreSQL.
 */
export function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      throw AppError.unauthorized('Missing Authorization header');
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (!match) {
      throw AppError.unauthorized('Authorization header must use Bearer token scheme');
    }

    const claims = verifyJwt(match[1]);
    const rawUserId = claims.sub ?? claims.userId ?? claims.id;
    const parsedUserId = uuidSchema.safeParse(rawUserId);
    if (!parsedUserId.success) {
      throw AppError.unauthorized('Authentication token is missing a valid subject');
    }

    let organizationId;
    if (claims.organizationId !== undefined) {
      const parsedOrgId = uuidSchema.safeParse(claims.organizationId);
      if (!parsedOrgId.success) {
        throw AppError.unauthorized('Authentication token contains an invalid organization scope');
      }
      organizationId = parsedOrgId.data;
    }

    req.user = {
      id: parsedUserId.data,
      ...(organizationId ? { organizationId } : {})
    };
    next();
  } catch (err) {
    next(err);
  }
}
