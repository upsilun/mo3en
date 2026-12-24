const icons = import.meta.glob('/node_modules/lucide/icons/{bell,list-todo,moon,sun,settings-2,user-round,layout-grid,calendar-days,plus,sparkles,chevron-right,chevron-left,clock-3,book-open,graduation-cap,users,ellipsis,check,map-pin,cloud-sun,cloud-fog,cloud-rain,cloud-snow,cloud-lightning,moon-star,sunrise,sunset,locate-fixed,x,trash-2,log-in,archive,calendar-range,notebook-pen,briefcase-business,maximize,minimize,minus,square,columns-4,list,heading-2,heading-3,list-ordered,list-checks,quote,bold,italic,strikethrough,code,code-xml,undo-2,redo-2,link,remove-formatting,chevron-down,circle-check,circle-dashed,inbox,copy,send,target,folder-plus,folder,pencil,tags,flag,user-plus,expand,eye-off,eye,arrow-up-left}.svg', {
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
import { categoryColor } from './categories.js'
export { categoryColor }
export const colorStyle = category => `style="--category:${categoryColor(category)}"`
export const typeIcon = type => ({ 'واجب': 'book-open', 'اختبار': 'graduation-cap', 'اجتماع': 'users', 'شخصي': 'notebook-pen' })[type] || 'clock-3'
export const repeatNames = { once: 'مرة واحدة', daily: 'يوميًا', weekly: 'أسبوعيًا', monthly: 'شهريًا' }
