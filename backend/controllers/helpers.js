const { createInstantBackup } = require('../services/backupService');

const VALID_VERTICALS = ['tensile_shades', 'landscaping'];

function isValidVertical(code, allowAll = false) {
  if (allowAll && code === 'all') return true;
  return VALID_VERTICALS.includes(code);
}

function parseJsonSafe(raw, fallback = {}) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (_err) {
    return fallback;
  }
}

function serializeCustomData(val, fallback = {}) {
  if (val === undefined || val === null) return JSON.stringify(fallback);
  if (typeof val === 'string') {
    try {
      JSON.parse(val);
      return val;
    } catch (_err) {
      return JSON.stringify(fallback);
    }
  }
  return JSON.stringify(val);
}

function toNumber(val, fallback = 0) {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

async function triggerInstantSaveBackup(reason) {
  return createInstantBackup(reason);
}

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

module.exports = {
  VALID_VERTICALS,
  isValidVertical,
  parseJsonSafe,
  serializeCustomData,
  toNumber,
  triggerInstantSaveBackup,
  asyncHandler,
  createHttpError,
};
