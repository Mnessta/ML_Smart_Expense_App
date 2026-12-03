import { getSupabase, unwrap } from './supabase'

export const PAGE_SIZE = 50

export async function fetchDashboardStats() {
  const rows = await unwrap(getSupabase().rpc('admin_dashboard_stats'))
  return rows?.[0] ?? null
}

export async function fetchUsers({ limit = PAGE_SIZE, offset = 0, search = '' } = {}) {
  const db = getSupabase()
  const args = { p_limit: limit, p_offset: offset, p_search: search || null }
  const [items, total] = await Promise.all([
    unwrap(db.rpc('admin_users', args)),
    unwrap(db.rpc('admin_user_count', { p_search: search || null })),
  ])
  return { items: items ?? [], total: Number(total ?? 0) }
}

export async function fetchExpensePage({
  limit = PAGE_SIZE,
  offset = 0,
  search = '',
  filter = 'all',
  category = null,
  from = null,
  to = null,
  largeThreshold = null,
} = {}) {
  return unwrap(getSupabase().rpc('admin_expenses_page', {
    p_limit: limit,
    p_offset: offset,
    p_search: search || null,
    p_filter: filter,
    p_category: category,
    p_from: from,
    p_to: to,
    p_large_threshold: largeThreshold,
  }))
}

export async function fetchCategories() {
  return (await unwrap(getSupabase().rpc('admin_expense_categories'))) ?? []
}

export async function fetchRecentExpenses(limit = 5, from = null, to = null) {
  const page = await fetchExpensePage({ limit, from, to })
  return page?.items ?? []
}

export async function fetchExpenseDays(year, month) {
  return (await unwrap(getSupabase().rpc('admin_expense_days', {
    p_year: year,
    p_month: month,
  }))) ?? []
}

export async function fetchExpenseMonths({ limit = PAGE_SIZE, offset = 0 } = {}) {
  return unwrap(getSupabase().rpc('admin_expense_months', {
    p_limit: limit,
    p_offset: offset,
  }))
}

export async function fetchMemberStats(userId) {
  const rows = await unwrap(getSupabase().rpc('admin_member_stats', { p_user_id: userId }))
  return rows?.[0] ?? null
}

export async function fetchMemberCategories(userId) {
  return (await unwrap(getSupabase().rpc('admin_member_categories', { p_user_id: userId }))) ?? []
}

export async function fetchMemberBudgets(userId) {
  return (await unwrap(getSupabase().rpc('admin_member_budgets', { p_user_id: userId }))) ?? []
}

export async function fetchBudgetsPage({ limit = PAGE_SIZE, offset = 0, search = '' } = {}) {
  return unwrap(getSupabase().rpc('admin_budgets_page', {
    p_limit: limit,
    p_offset: offset,
    p_search: search || null,
  }))
}

export async function fetchAdminsPage({ limit = PAGE_SIZE, offset = 0 } = {}) {
  return unwrap(getSupabase().rpc('admin_list', {
    p_limit: limit,
    p_offset: offset,
  }))
}

export async function fetchAllExpenses(options) {
  const rows = []
  let offset = 0
  let total = 0
  do {
    const page = await fetchExpensePage({ ...options, limit: PAGE_SIZE, offset })
    const items = page?.items ?? []
    total = Number(page?.total ?? 0)
    rows.push(...items)
    offset += items.length
    if (items.length === 0) break
  } while (offset < total)
  return rows
}
