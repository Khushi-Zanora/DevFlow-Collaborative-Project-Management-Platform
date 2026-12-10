import { AppError } from '../utils/app-error.js';

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message
  }));
}

/**
 * Validate request params, query, and body with Zod schemas.
 */
export function validate({ params, query, body } = {}) {
  return (req, _res, next) => {
    const issues = [];

    if (params) {
      const result = params.safeParse(req.params);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error.issues));
      } else {
        req.params = result.data;
      }
    }

    if (query) {
      const result = query.safeParse(req.query);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error.issues));
      } else {
        req.query = result.data;
      }
    }

    if (body) {
      const result = body.safeParse(req.body);
      if (!result.success) {
        issues.push(...formatZodIssues(result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (issues.length > 0) {
      return next(
        new AppError(400, issues[0].message, {
          code: 'VALIDATION_ERROR',
          errors: issues
        })
      );
    }

    next();
  };
}
