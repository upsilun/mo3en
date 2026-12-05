const icons = import.meta.glob('/node_modules/lucide/icons/{asterisk,bell,list-todo,moon,sun,settings-2,user-round,layout-grid,calendar-days,plus,sparkles,chevron-right,chevron-left,clock-3,book-open,graduation-cap,users,ellipsis,check,map-pin,cloud-sun,cloud-fog,cloud-rain,cloud-snow,cloud-lightning,moon-star,sunrise,sunset,locate-fixed,x,trash-2,log-in,archive,calendar-range,notebook-pen,briefcase-business,maximize,minimize,minus,square}.svg', {
  query: '?raw', import: 'default', eager: true
})
export const icon = name => icons[`/node_modules/lucide/icons/${name}.svg`] || ''
export const escaped = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
export function hydrateIcons(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) {
    node.innerHTML = icon(node.dataset.icon)
    node.setAttribute('aria-hidden', 'true')
  }
}
const previousColors = ['#9d87cc', '#7ca698', '#d7a17a', '#769bd3', '#cc8798', '#929c6f', '#b48cc0', '#669eae',
  '#c5a45d', '#b47961', '#648caa', '#a689ad', '#669786', '#b9a574', '#cb8e82', '#878ebd']
export const colors = ['#e33b42', '#f28524', '#a7653f', '#ae45d4', '#df489b', '#44a332', '#285fd9', '#00a5c1',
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
export const colorStyle = category => `style="--category:${categoryColor(category)}"`
export const typeIcon = type => ({ 'واجب': 'book-open', 'اختبار': 'graduation-cap', 'اجتماع': 'users', 'شخصي': 'notebook-pen' })[type] || 'clock-3'
export const repeatNames = { once: 'مرة واحدة', daily: 'يوميًا', weekly: 'أسبوعيًا', monthly: 'شهريًا' }
