/**
 * Operational HTTP error with consistent status code, error code, and optional field errors.
 */
export class AppError extends Error {
  constructor(statusCode, message, { code, errors } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
    if (code) this.code = code;
    if (errors) this.errors = errors;
  }

  static badRequest(message, details) {
    return new AppError(400, message, { code: 'BAD_REQUEST', ...details });
  }

  static unauthorized(message = 'Authentication required') {
    return new AppError(401, message, { code: 'UNAUTHORIZED' });
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppError(403, message, { code: 'FORBIDDEN' });
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, message, { code: 'NOT_FOUND' });
  }

  static conflict(message = 'Resource conflict') {
    return new AppError(409, message, { code: 'CONFLICT' });
  }
}
