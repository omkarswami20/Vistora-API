// An error we expect and can explain to the client (wrong password, not found, ...).
// Throw it from any layer; the global error handler turns it into { message } + status code.
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
