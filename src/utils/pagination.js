'use strict';

/**
 * Parse ?page=&limit=&sort=&order=&q= from a URLSearchParams.
 * `allowedSorts` whitelists sortable fields so clients cannot sort by
 * arbitrary internal properties.
 *
 * @param {URLSearchParams} searchParams
 * @param {string[]} allowedSorts
 * @param {string} [defaultSort]
 * @returns {import('../types').ListQuery}
 */
function parseListQuery(searchParams, allowedSorts, defaultSort = 'createdAt') {
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '', 10) || 1);
  const rawLimit = parseInt(searchParams.get('limit') ?? '', 10) || 20;
  const limit = Math.min(100, Math.max(1, rawLimit));
  const sortParam = searchParams.get('sort');
  const sort = sortParam && allowedSorts.includes(sortParam) ? sortParam : defaultSort;
  const order = /** @type {import('../types').SortOrder} */ (
    searchParams.get('order') === 'asc' ? 'asc' : 'desc'
  );
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  return { page, limit, sort, order, q };
}

/** Apply search → sort → paginate to an in-memory array. */
function applyListQuery(items, query, searchFields) {
  let result = items;
  if (query.q) {
    result = result.filter((item) =>
      searchFields.some((field) =>
        String(item[field] ?? '').toLowerCase().includes(query.q),
      ),
    );
  }
  const direction = query.order === 'asc' ? 1 : -1;
  result = [...result].sort((a, b) => {
    const av = a[query.sort] ?? '';
    const bv = b[query.sort] ?? '';
    if (av < bv) return -1 * direction;
    if (av > bv) return 1 * direction;
    return 0;
  });
  const total = result.length;
  const start = (query.page - 1) * query.limit;
  return {
    items: result.slice(start, start + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

module.exports = { parseListQuery, applyListQuery };
