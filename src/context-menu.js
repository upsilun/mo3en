import { icon, escaped as e } from './ui.js'

const editable = 'input,textarea,select,[contenteditable=true]'
const readable = '.note-reader,.note-prose,.note-form,.note-card'
export function installMenu({desktop,state,create,exclude,confirmRemoval,notify}) {
  const menu=document.createElement('div')
  menu.className='mo-menu'
  menu.setAttribute('popover','manual')
  menu.setAttribute('role','menu')
  menu.setAttribute('aria-label','إجراءات معين')
  const open=()=>menu.matches(':popover-open')
  const close=()=>{ if(open()) menu.hidePopover() }
  let actions=[]
  let anchor
  function add(label,glyph,run) { actions.push({label,glyph,run}) }
  function click(label,glyph,button) {
    if(button && !button.disabled && !button.hidden)
      add(label,glyph,()=>button.isConnected && button.click())
  }
  async function paste(el) {
    const value=await navigator.clipboard.readText()
    if (!el.isConnected || !value) return
    el.focus()
    document.execCommand('insertText',false,value)
  }
  function build(target) {
    actions=[]
    const field=target.closest(editable)
    const card=target.closest('.entry,.task-card,.ongoing-task,.goal-card,.note-card')
    const filter=target.closest('[data-action=filter]')
    const day=target.closest('[data-day][data-cal=date],[data-action=day]')
    const modal=target.closest('dialog')
    const element=target.closest('button')
    if (field || target.closest(readable) && getSelection().toString()) {
      const selection=getSelection().toString()
      if (field?.type!=='password' && (selection || field)) {
        add('نسخ','copy',()=>{ field?.focus(); document.execCommand('copy') })
        if(field && !field.readOnly) add('قص','pencil',()=>{field.focus(); document.execCommand('cut')})
      }
      if(field && !field.readOnly && !field.disabled) add('لصق','notebook-pen',()=>paste(field))
      add('تحديد الكل','expand',()=>{
        if(field) { field.focus(); document.execCommand('selectAll'); return }
        const range=document.createRange()
        range.selectNodeContents(target.closest(readable))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
      })
      return
    }
    if (day) {
      const key=day.dataset.day||day.dataset.date
      click('عرض اليوم','calendar-days',day)
      for (const [kind,label,glyph] of [['reminders','تذكير لهذا اليوم','bell'],['tasks','مهمة لهذا اليوم','list-todo']]) {
        add(label,glyph,()=>create(kind,key))
      }
      return
    }
    if (modal) {
      if (element) click(element.getAttribute('aria-label') || element.innerText.trim() || 'اختيار','check',element)
      else click('تحرير الملاحظة','pencil',modal.querySelector('[data-action=note-edit]'))
      if(!element?.matches('[data-action=close],[data-cal=close],[data-cal=back]'))
        click('إغلاق','x',modal.querySelector('[data-action=close],[data-cal=close],[data-cal=back]'))
      return
    }
    if (!state.user) {
      click('تسجيل الدخول','user-round',document.querySelector('#account'))
      click('إنشاء حساب','user-plus',document.querySelector('#signup'))
      return
    }
    if (filter) {
      const id=filter.dataset.id
      click(id ? (filter.ariaPressed==='true'?'إلغاء التحديد':'تحديد التصنيف') : 'عرض الكل','tags',filter)
      if(id) {
        const hidden=state.excluded[state.tab]?.includes(id)
        add(hidden?'إظهار ضمن الكل':'إخفاء من الكل',hidden?'eye':'eye-off',()=>exclude(id))
        click('عرض الكل','layout-grid',document.querySelector('[data-action=filter][data-id=""]'))
      }
      click('إدارة التصنيفات','settings-2',document.querySelector('.category-manage'))
      return
    }
    if(card) {
      click('فتح الملاحظة','notebook-pen',card.querySelector('[data-action=note-open]'))
      click('تحرير','pencil',card.querySelector('[data-action=edit],[data-action=edit-goal]'))
      if (card.matches('.ongoing-task')) {
        const id=card.querySelector('[data-action=complete]').dataset.id
        add('تحرير المهمة','pencil',()=>create('tasks',null,id))
      }
      const complete=card.querySelector('[data-action=complete]')
      click(complete?.innerText.trim(),'check',complete)
      if(element?.matches('[data-action=step]')) click('تغيير حالة المرحلة','circle-check',element)
      const title=card.querySelector('.item-title, h3 button, .goal-copy strong, h3')?.innerText
      if (title) add('نسخ العنوان','copy',()=>navigator.clipboard.writeText(title.trim()))
      const id=card.querySelector('[data-id]')?.dataset.id
      const item=state.items.find(i=>i.id===id)
      if (item && card.matches('.entry,.task-card,.ongoing-task')) add('حذف…','trash-2',()=>confirmRemoval(item))
    } else if (target.closest('.clock-card')) {
      const time=document.querySelector('.clock-time')
      click(time.title,'clock-3',time)
      click('تغيير المدينة','map-pin',document.querySelector('#clock-city'))
      click('تفاصيل التاريخ','calendar-days',document.querySelector('#clock-gregorian'))
      click('تفاصيل القمر','moon',document.querySelector('.sky-moon'))
      click('مواقيت الصلاة','sun',document.querySelector('[data-action=prayer-schedule]'))
      const snow=document.querySelector('.snow-toggle')
      click(snow.title,'sparkles',snow)
      return
    } else if (element && !element.matches('[data-action=add],[data-action=note-new],[data-action=goal-new],[data-action=calendar-expand]')) {
      click(element.getAttribute('aria-label') || element.innerText.trim() || 'فتح','arrow-up-left',element)
    }
    add('تذكير جديد','bell',()=>create('reminders'))
    add('مهمة جديدة','list-todo',()=>create('tasks'))
    add('ملاحظة جديدة','notebook-pen',()=>create('notes'))
    add('هدف جديد','target',()=>create('goals'))
    if(!card) {
      click('تكبير التقويم','calendar-days',document.querySelector('.calendar-expand'))
      if(!target.closest('#settings')) click('الإعدادات','settings-2',document.querySelector('#settings'))
    }
  }
  document.addEventListener('contextmenu',event=>{
    event.preventDefault()
    if(menu.contains(event.target)) return
    close()
    anchor=event.target
    build(anchor)
    if(!actions.length) return
    const host=anchor.closest('dialog')||document.body
    host.append(menu)
    menu.innerHTML=actions.map((a,i)=>`<button role="menuitem" type="button" data-command="${i}">${icon(a.glyph)}${e(a.label)}</button>`).join('')
    menu.showPopover()
    const rect=anchor.getBoundingClientRect()
    menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,(event.clientX||rect.right)-menu.offsetWidth))+'px'
    menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,event.clientY||rect.bottom))+'px'
    if(!event.clientX && !event.clientY) menu.firstElementChild.focus()
  })
  menu.addEventListener('mousedown',event=>event.preventDefault())
  menu.addEventListener('click',event=>{
    const command=event.target.closest('[data-command]')
    if (!command) return
    event.stopPropagation()
    const choice=actions[command.dataset.command]
    close()
    Promise.resolve().then(()=>choice.run()).catch(()=>notify('تعذّر تنفيذ الإجراء. تحقق من صلاحية الحافظة.'))
  })
  document.addEventListener('pointerdown',event=>{ if(!menu.contains(event.target)) close() },true)
  for (const type of ['wheel','touchmove']) document.addEventListener(type,event=>{
    if (!menu.contains(event.target)) close()
  },{capture:true,passive:true})
  window.addEventListener('blur',close)
  window.addEventListener('resize',close)
  document.addEventListener('close',event=>{if(event.target.contains(menu)) close()},true)
  document.addEventListener('keydown',event=>{
    if(open()) {
      const key=event.key
      if(['ArrowDown','ArrowUp','Escape','Tab'].includes(key)) {
        event.stopImmediatePropagation()
        event.preventDefault()
        if(key==='Escape'||key==='Tab') {close();anchor?.focus?.();return}
        const buttons=[...menu.children],index=buttons.indexOf(document.activeElement)
        buttons[(index+(key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()
        return
      }
    }
    if(!desktop) return
    if((event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)) ||
      ['BrowserBack','BrowserForward'].includes(event.key) ||
      (event.key==='Backspace' && !event.target.closest(editable))) event.preventDefault()
  },true)
  if(desktop) {
    document.documentElement.classList.add('desktop-app')
    window.navigation?.addEventListener('navigate',event=>{
      if(event.navigationType==='traverse' && event.cancelable) event.preventDefault()
    })
    for (const type of ['mousedown','mouseup','auxclick']) window.addEventListener(type,event=>{
      if(event.button===3||event.button===4) event.preventDefault()
    },true)
    document.addEventListener('click',event=>{
      if(event.target.closest('a.brand')) {event.preventDefault();window.scrollTo({top:0})}
    },true)
    document.addEventListener('dragstart',event=>{if(!event.target.closest(editable+', '+readable))event.preventDefault()})
  }
}
