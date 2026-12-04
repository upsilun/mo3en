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
export const colors = ['#9d87cc', '#7ca698', '#d7a17a', '#769bd3', '#cc8798', '#929c6f', '#b48cc0', '#669eae']
export const categoryColor = category => /^#[0-9a-f]{6}$/i.test(category?.color ?? '') ? category.color : '#9b9ba8'
export const colorStyle = category => `style="--category:${categoryColor(category)}"`
export const typeIcon = type => ({ 'واجب': 'book-open', 'اختبار': 'graduation-cap', 'اجتماع': 'users', 'شخصي': 'notebook-pen' })[type] || 'clock-3'
export const repeatNames = { once: 'مرة واحدة', daily: 'يوميًا', weekly: 'أسبوعيًا', monthly: 'شهريًا' }
