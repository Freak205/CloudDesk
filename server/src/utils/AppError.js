// Operational error carrying an HTTP status. Thrown by services/controllers, rendered by errorHandler.
class AppError extends Error {
  constructor(message, statusCode = 500, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    if (details) this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message = 'Bad request', details) { return new AppError(message, 400, details); }
  static unauthorized(message = 'Authentication required') { return new AppError(message, 401); }
  static forbidden(message = 'You do not have permission to perform this action') { return new AppError(message, 403); }
  static notFound(message = 'Resource not found') { return new AppError(message, 404); }
  static conflict(message = 'Conflict') { return new AppError(message, 409); }
}

module.exports = AppError;
