export const otherKind = kind => kind === 'tasks' ? 'reminders' : 'tasks'

export function visibleInCategory(state, item) {
  const kind = item.kind || 'notes'
  if (state.tab !== 'notes' && state.categoryIds?.length) return state.categoryIds.includes(item.category)
  if (kind === 'notes' && state.categoryIds?.length) return state.categoryIds.includes(item.category)
  return !state.excluded?.[kind]?.includes(item.category)
}

const previousColors = ['#9d87cc', '#7ca698', '#d7a17a', '#769bd3', '#cc8798', '#929c6f', '#b48cc0', '#669eae',
  '#c5a45d', '#b47961', '#648caa', '#a689ad', '#669786', '#b9a574', '#cb8e82', '#878ebd']
const colors = ['#e33b42', '#f28524', '#a7653f', '#ae45d4', '#df489b', '#44a332', '#285fd9', '#00a5c1',
  '#efca28', '#952353', '#39565e', '#f0f0f5', '#078368', '#737b28', '#ed684c', '#6260a1']

export function categoryColor(category) {
  if (/^#[0-9a-f]{6}$/i.test(category?.color ?? '')) {
    const saved = category.color.toLowerCase()
    return colors[previousColors.indexOf(saved)] || saved
  }
  if (!category?.id) return '#9b9ba8'
  const hash = [...category.id].reduce((value, char) => (Math.imul(31, value) + char.codePointAt(0)) >>> 0, 2166136261)
  return colors[hash % colors.length]
}

export function nextColor(categories) {
  const used = new Set(categories.map(categoryColor))
  const unused = colors.filter(color => !used.has(color))
  const palette = unused.length ? unused : colors
  return palette[Math.floor(Math.random() * palette.length)]
}

export function categoriesFor({ categories, items }, kind) {
  // Old records had no kind. Keep existing links in both sections, and default unused ones to reminders.
  const usedHere = new Set()
  const usedElsewhere = new Set()
  for (const item of items) {
    if (!item.category) continue
    if (item.kind === kind) usedHere.add(item.category)
    else usedElsewhere.add(item.category)
  }
  return categories.filter(category => {
    if (category.kind) return category.kind === kind
    return usedHere.has(category.id) || (kind === 'reminders' && !usedElsewhere.has(category.id))
  })
}

export function importableCategories(state, kind) {
  const existing = new Set(categoriesFor(state, kind).map(category => category.title))
  return categoriesFor(state, otherKind(kind)).filter(category => !existing.has(category.title))
}
