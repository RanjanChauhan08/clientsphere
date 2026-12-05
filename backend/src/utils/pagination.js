const { z } = require('zod');

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function parsePagination(query) {
  const { page, pageSize } = paginationSchema.parse(query);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function paginatedResponse(rows, total, page, pageSize) {
  return {
    data: rows,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

module.exports = { parsePagination, paginatedResponse, paginationSchema };
