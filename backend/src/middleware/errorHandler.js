class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function notFoundHandler(req, res, next) {
  next(new ApiError(404, 'not_found', `No route for ${req.method} ${req.path}`));
}

// Centralized error formatter: never leak stack traces or internals to clients.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const code = err.code || 'internal_error';
  const message = status >= 500 ? 'An unexpected error occurred.' : err.message;

  if (req.log) {
    req.log.error({ err, requestId: req.id }, 'request_failed');
  }

  res.status(status).json({
    error: {
      code,
      message,
      requestId: req.id,
      details: status < 500 ? err.details : undefined,
    },
  });
}

module.exports = { ApiError, notFoundHandler, errorHandler };
