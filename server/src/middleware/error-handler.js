import { ZodError } from 'zod';

function normalizeError(err) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return {
      status: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body'
    };
  }

  if (err instanceof ZodError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: err.issues[0]?.message || 'Validation failed',
      errors: err.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join('.') : 'body',
        message: issue.message
      }))
    };
  }

  if (err?.code === 'P2025') {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'Requested record was not found'
    };
  }

  if (err?.code === 'P2002') {
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'Resource already exists'
    };
  }

  if (err?.code === 'P2003') {
    return {
      status: 400,
      code: 'INVALID_REFERENCE',
      message: 'Invalid related resource reference'
    };
  }

  const status = Number(err.statusCode || err.status || 500);
  return {
    status,
    code: err.code,
    message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    errors: err.errors
  };
}

export function errorHandler(err, _req, res, _next) {
  const normalized = normalizeError(err);
  if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    console.error(err);
  }

  res.status(normalized.status).json({
    success: false,
    message: normalized.message,
    ...(normalized.code ? { code: normalized.code } : {}),
    ...(normalized.errors ? { errors: normalized.errors } : {}),
    ...(process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test' ? { stack: err.stack } : {})
  });
}
