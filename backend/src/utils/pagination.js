const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

// Input is already validated/converted by express-validator (see validators).
const getPagination = ({ page, limit } = {}) => {
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT;
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
};

const buildPaginationMeta = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  pages: Math.max(1, Math.ceil(total / limit)),
});

module.exports = { getPagination, buildPaginationMeta, DEFAULT_LIMIT, MAX_LIMIT };
