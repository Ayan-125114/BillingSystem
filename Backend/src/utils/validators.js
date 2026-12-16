class AppError extends Error {
  constructor(status, message, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireNonEmptyString(value, fieldName, maxLen = 200) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, `${fieldName} is required`, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLen) {
    throw new AppError(400, `${fieldName} exceeds ${maxLen} characters`, 'VALIDATION_ERROR');
  }
  return trimmed;
}

function requirePositiveInt(value, fieldName) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `${fieldName} must be a positive integer`, 'VALIDATION_ERROR');
  }
  return num;
}

function requireNonNegativeNumber(value, fieldName) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, `${fieldName} must be a non-negative number`, 'VALIDATION_ERROR');
  }
  return num;
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

module.exports = {
  AppError,
  requireNonEmptyString,
  requirePositiveInt,
  requireNonNegativeNumber,
  getClientIp
};
