const { ApiError } = require('./errorHandler');

/** Validates req.body against a zod schema; 400s with field errors on failure. */
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new ApiError(400, 'validation_error', 'Request body failed validation', result.error.flatten()));
    }
    req.body = result.data;
    next();
  };
}

function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return next(new ApiError(400, 'validation_error', 'Query parameters failed validation', result.error.flatten()));
    }
    req.query = result.data;
    next();
  };
}

module.exports = { validateBody, validateQuery };
