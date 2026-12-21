const ApiError = require('../../utils/ApiError');

// An ApiError with a machine-readable `code`. The shared errorHandler already knows how to
// render ApiError; it additionally copies `code` into the JSON body when present.
class AiError extends ApiError {
  constructor(statusCode, code, message) {
    super(statusCode, message);
    this.name = 'AiError';
    this.code = code;
  }
}

module.exports = AiError;
