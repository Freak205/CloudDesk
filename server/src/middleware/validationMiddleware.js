const { z } = require('zod');

const isObjectId = (v) => /^[a-f\d]{24}$/i.test(v);
const objectIdSchema = z.string().refine(isObjectId, { message: 'Invalid id' });

// validate({ body, query, params }) parses each part with its zod schema.
// Express 5 makes req.query read-only, so parsed values are stored on req.validated.
// Controllers must read req.validated.{body,query,params}, never raw req.* input.
function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      req.validated = req.validated || {};
      for (const part of ['params', 'query', 'body']) {
        if (schemas[part]) req.validated[part] = schemas[part].parse(req[part] ?? {});
      }
      next();
    } catch (err) {
      next(err); // ZodError -> 400 in errorHandler
    }
  };
}

module.exports = { validate, objectIdSchema, isObjectId };
