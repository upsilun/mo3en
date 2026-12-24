import { Marked } from 'marked'
import DOMPurify from 'dompurify'
import { gregorian } from './dates.js'
import { escaped as e, icon, colorStyle } from './ui.js'
import { actionRow, categoryField, errorField } from './forms.js'
import { categoryChips } from './board.js'
import { categoriesFor, visibleInCategory } from './categories.js'
import { goalsMarkup } from './goals.js'
import { emojis, noteEmoji, singleEmoji } from './note-emoji.js'
import { linkControls, relatedMarkup } from './note-links.js'

// Fetch a single editor module while the current deployment's assets are fresh.
// Reading and plain-text editing remain available if the network is interrupted.
const richEditor = import('./rich-editor.js').catch(() => null)

const sizes = { small: 'صغيرة', medium: 'متوسطة', large: 'كبيرة' }
const sizeRank = { small: 1, medium: 2, large: 3 }
const allowedTags = ['p', 'strong', 'em', 'del', 's', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ol', 'ul', 'li', 'blockquote', 'br', 'hr', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'td', 'th']
const tools = [
  ['heading-2', 'عنوان', 'heading', { level: 2 }],
  ['bold', 'عريض', 'bold'], ['italic', 'مائل', 'italic'], ['strikethrough', 'يتوسطه خط', 'strike'],
  ['list', 'قائمة', 'bulletList'], ['list-ordered', 'قائمة مرقّمة', 'orderedList'],
  ['list-checks', 'قائمة اختيار', 'taskList'], ['quote', 'اقتباس', 'blockquote'],
  ['code', 'شيفرة', 'code'], ['code-xml', 'كتلة شيفرة', 'codeBlock'],
  ['link', 'رابط', 'link'], ['undo-2', 'تراجع', 'undo'], ['redo-2', 'إعادة', 'redo']
]

const renderer = new Marked({
  renderer: {
    html: token => e(token.text),
    image: token => e(token.text),
    checkbox: token => token.checked ? '☑ ' : '☐ '
  }
})

function preview(markdown) {
  const html = renderer.parse(markdown.slice(0, 1300))
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: allowedTags, ALLOWED_ATTR: [] })
}

export function noteReader(note, state) {
  const prose = DOMPurify.sanitize(renderer.parse(note.markdown), {
    ALLOWED_TAGS: [...allowedTags, 'a'], ALLOWED_ATTR: ['href'], ALLOWED_URI_REGEXP: /^https?:\/\//i,
    RETURN_DOM_FRAGMENT: true
  })
  for (const a of prose.querySelectorAll('a[href]')) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  const content = document.createElement('div')
  content.append(prose)
  return `<article class="note-reader" data-id="${e(note.id)}">
    <div class="note-prose">${content.innerHTML}</div>
    <div class="note-relations">${relatedMarkup(note, state)}</div>
    <footer><span>آخر تعديل · ${gregorian(new Date(note.updatedAt), { month: 'long', day: 'numeric', year: 'numeric' })}</span>
      <button type="button" class="text-button" data-action="note-edit" data-id="${e(note.id)}">تحرير</button></footer>
  </article>`
}

export const readerTitle = note => [noteEmoji(note), note.title].filter(Boolean).join(' ')

// Firestore replaces note objects on every new notes snapshot. Reuse previews
// when unrelated calendar or preference updates re-render the same cards.
const cardContent = new WeakMap()
function noteContent(note) {
  if (!cardContent.has(note)) {
    cardContent.set(note, { glyph: e(noteEmoji(note)), body: preview(note.markdown) })
  }
  return cardContent.get(note)
}

export function notesPanel(state) {
  const goals = state.journal === 'goals'
  const heading = `<div class="journal-tabs" role="group" aria-label="المفكرة والأهداف">
      <button type="button" data-action="journal" data-view="notes" aria-pressed="${!goals}">${icon('notebook-pen')} الملاحظات</button>
      <button type="button" data-action="journal" data-view="goals" aria-pressed="${goals}">${icon('target')} الأهداف</button>
    </div>
  <div class="panel-heading journal-heading">
    ${goals ? `<button type="button" class="text-button" data-action="group-new">${icon('folder-plus')} مجموعة جديدة</button>` : ''}
    <button type="button" data-action="${goals ? 'goal-new' : 'note-new'}" class="button primary create-action">${icon('plus')}${goals ? 'هدف جديد' : 'ملاحظة جديدة'}</button>
  </div>`
  if (goals) return heading + goalsMarkup(state)
  const categories = categoriesFor(state, 'notes')
  const byId = new Map(categories.map(category => [category.id, category]))
  const sorted = state.notes.filter(note => visibleInCategory(state, note))
    .sort((a, b) => b.opens - a.opens || sizeRank[b.size] - sizeRank[a.size]
    || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
  return `${heading}<div class="filters">${categoryChips(categories, state.categoryIds, state.excluded?.notes)}</div>
  <div class="notes-grid">${sorted.map(note => {
    const category = byId.get(note.category)
    return `<article class="note-card" data-size="${note.size}" ${category ? colorStyle(category) : ''}>
    <h3><span class="note-glyph" aria-hidden="true">${noteContent(note).glyph}</span><button type="button" data-action="note-open" data-id="${e(note.id)}">${e(note.title)}</button></h3>
    <div class="note-prose" aria-hidden="true">${noteContent(note).body}</div>
    <footer><time datetime="${new Date(note.updatedAt).toISOString()}">${gregorian(new Date(note.updatedAt), { day: 'numeric', month: 'long' })}</time>${category ? `<span>${category.shared ? icon('users') : ''} ${e(category.title)}</span>` : icon('notebook-pen')}</footer>
  </article>` }).join('')}</div>`
}

export function noteForm(note, state) {
  const size = note?.size ?? 'medium'
  return `<form class="form note-form" data-form="note" data-id="${e(note?.id ?? crypto.randomUUID())}">
    <div class="emoji-area" data-choice="${e(note?.emoji || 'auto')}">
      <button type="button" class="emoji-current" aria-label="اختيار رمز الملاحظة" aria-expanded="false" aria-controls="emoji-options"><span></span><small></small>${icon('chevron-down')}</button>
      <div id="emoji-options" hidden>
        <div class="emoji-actions">
          <button type="button" class="chip" data-emoji="auto">تلقائي</button>
          <button type="button" class="chip" data-emoji="random">عشوائي</button>
          <button type="button" class="chip" data-emoji="hidden">إخفاء</button>
          <input dir="auto" aria-label="رمز من لوحة المفاتيح" placeholder="الصق إيموجي" maxlength="48">
        </div>
        <div class="emoji-choices">${emojis.map(glyph => `<button type="button" data-emoji="${glyph}">${glyph}</button>`).join('')}</div>
      </div>
    </div>
    <input name="title" aria-label="عنوان الملاحظة" placeholder="عنوان الملاحظة" required maxlength="120" value="${e(note?.title)}">
    <div class="note-paper">
      <div class="note-tools" role="group" aria-label="تنسيق النص">
        ${tools.map(([glyph, label, tool]) => `<button type="button" data-tool="${tool}" class="icon-button" aria-label="${label}" title="${label}">${icon(glyph)}</button>`).join('')}
      </div>
      <div class="note-link" hidden>
        <input type="url" name="url" dir="ltr" disabled placeholder="https://" aria-label="عنوان الرابط">
        <button type="button" class="button" data-link="apply">تطبيق</button>
        <button type="button" class="text-button" data-link="remove">إزالة الرابط</button>
      </div>
      <div class="note-visual note-prose"></div>
      <textarea hidden class="note-source" name="markdown" dir="auto" aria-label="نص Markdown" maxlength="50000" spellcheck="false">${e(note?.markdown)}</textarea>
    </div>
    ${categoryField(state, 'notes', note)}
    ${linkControls}
    <div class="note-options">
      <fieldset><legend>حجم البطاقة</legend>
        <div class="chips">${Object.entries(sizes).map(([value, label]) => `<label><input type="radio" name="size" value="${value}" ${size === value ? 'checked' : ''}><span class="chip">${label}</span></label>`).join('')}</div>
      </fieldset>
      <button type="button" data-source class="text-button" aria-pressed="false">عرض Markdown</button>
    </div>
    <div class="note-confirm" hidden>
      <span>${note?.shared ? 'حذف الملاحظة لدى كل الأعضاء؟' : 'حذف الملاحظة؟'}</span>
      <button class="button" type="button" data-action="cancel-note-delete">تراجع</button>
      <button class="button danger" type="button" data-action="delete-note">تأكيد الحذف</button>
    </div>
    ${errorField}${actionRow('حفظ', note?.id)}
  </form>`
}

export async function mountEditor(form) {
  let timeout
  const loaded = await Promise.race([richEditor, new Promise(resolve => {
    timeout = setTimeout(() => resolve(null), 6000)
  })])
  clearTimeout(timeout)
  const { Editor, StarterKit, Markdown, TaskItem, TaskList } = loaded ?? {}
  if (!form.isConnected) return
  const source = form.elements.markdown
  const visual = form.querySelector('.note-visual')
  const toolbar = form.querySelector('.note-tools')
  const toggle = form.querySelector('[data-source]')
  const url = form.elements.url
  const linkPanel = form.querySelector('.note-link')
  const error = form.querySelector('.form-error')
  let changed = false
  let editor
  try {
    if (!Editor) throw new Error('Editor module unavailable')
    editor = new Editor({
      element: visual, content: source.value, contentType: 'markdown',
      extensions: [StarterKit.configure({ link: { openOnClick: false, autolink: false } }), TaskList, TaskItem.configure({ nested: true }), Markdown],
      editorProps: { attributes: { role: 'textbox', 'aria-label': 'نص الملاحظة', 'aria-multiline': 'true', dir: 'rtl' } },
      onUpdate: () => { changed = true }
    })
    bindTools()
  } catch (failure) {
    console.warn('Rich editor unavailable', failure.name)
    editor?.destroy()
    editor = null
    visual.hidden = toolbar.hidden = toggle.hidden = true
    source.hidden = false
    error.textContent = 'التنسيق غير متاح حاليًا. يمكنك تعديل النص وحفظه بصيغة Markdown.'
  }
  function markdown() {
    return source.hidden && changed ? editor.getMarkdown() : source.value
  }
  function bindTools() {
    function refreshTools() {
      for (const [, , tool, attributes] of tools) {
        const button = toolbar.querySelector(`[data-tool="${tool}"]`)
        if (tool === 'undo' || tool === 'redo') button.disabled = !editor.can()[tool]()
        else button.setAttribute('aria-pressed', editor.isActive(tool, attributes))
      }
    }
    editor.on('transaction', refreshTools)
    refreshTools()
    function hideLink() {
      linkPanel.hidden = url.disabled = true
      error.textContent = ''
    }
    function applyLink(remove) {
      const href = url.value.trim()
      if (!remove && !/^https?:\/\/[^\s]+$/i.test(href)) {
        error.textContent = 'أدخل رابطًا يبدأ بـ https:// أو http://'
        return
      }
      const chain = editor.chain().focus().extendMarkRange('link')
      if (remove) chain.unsetLink().run()
      else if (editor.state.selection.empty && !editor.isActive('link')) {
        chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
      } else chain.setLink({ href }).run()
      hideLink()
    }
    linkPanel.addEventListener('click', event => {
      const action = event.target.closest('[data-link]')?.dataset.link
      if (action) applyLink(action === 'remove')
    })
    url.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); applyLink(false) }
    })
    toolbar.addEventListener('mousedown', event => event.preventDefault())
    toolbar.addEventListener('click', event => {
      const name = event.target.closest('[data-tool]')?.dataset.tool
      if (!name) return
      if (name === 'link') {
        url.value = editor.getAttributes('link').href || ''
        linkPanel.hidden = url.disabled = false
        url.focus()
        return
      }
      hideLink()
      const chain = editor.chain().focus()
      if (name === 'undo' || name === 'redo') chain[name]().run()
      else if (name === 'heading') chain.toggleHeading({ level: 2 }).run()
      else chain[`toggle${name[0].toUpperCase()}${name.slice(1)}`]().run()
    })
    toggle.addEventListener('click', () => {
      hideLink()
      const showSource = source.hidden
      if (showSource) source.value = markdown()
      else {
        try {
          editor.commands.setContent(source.value, { contentType: 'markdown', emitUpdate: false })
        } catch {
          error.textContent = 'تعذّر عرض التنسيق. يمكنك حفظ النص كما هو.'
          return
        }
        changed = false
      }
      visual.hidden = toolbar.hidden = showSource
      source.hidden = !showSource
      toggle.setAttribute('aria-pressed', showSource)
      toggle.textContent = showSource ? 'العودة للمحرر' : 'عرض Markdown'
      if (showSource) source.focus()
      else editor.commands.focus()
    })
  }
  const picker = form.querySelector('.emoji-area')
  const current = picker.querySelector('.emoji-current')
  const options = picker.querySelector('#emoji-options')
  const custom = options.querySelector('input')
  let timer
  function paintEmoji() {
    const emoji = picker.dataset.choice
    const next = noteEmoji({ emoji, id: form.dataset.id, title: form.elements.title.value, markdown: markdown() })
    const glyph = current.querySelector('span')
    if (glyph.textContent !== next) {
      glyph.textContent = next
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        glyph.animate([{ scale: .8, opacity: .6 }, { scale: 1, opacity: 1 }], { duration: 180 })
      }
    }
    current.querySelector('small').textContent = emoji === 'auto' ? 'تلقائي' : next ? 'تغيير الرمز' : 'إضافة رمز'
    for (const button of picker.querySelectorAll('[data-emoji]')) button.setAttribute('aria-pressed', button.dataset.emoji === emoji)
  }
  function togglePicker(open) {
    options.hidden = !open
    current.setAttribute('aria-expanded', open)
    custom.value = ''
    custom.setCustomValidity('')
  }
  function choose(choice) {
    picker.dataset.choice = choice === 'random' ? emojis[Math.floor(Math.random() * emojis.length)] : choice
    paintEmoji()
    togglePicker(false)
    current.focus()
  }
  current.addEventListener('click', () => togglePicker(options.hidden))
  options.addEventListener('click', event => {
    const choice = event.target.closest('[data-emoji]')?.dataset.emoji
    if (choice) choose(choice)
  })
  custom.addEventListener('input', event => {
    if (event.isComposing) return
    const value = custom.value.trim()
    if (singleEmoji(value)) choose(value)
    else custom.setCustomValidity(value ? 'أدخل رمزًا تعبيريًا واحدًا.' : '')
  })
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !options.hidden) {
      event.preventDefault()
      togglePicker(false)
      current.focus()
    }
  })
  const refresh = () => {
    clearTimeout(timer)
    if (picker.dataset.choice === 'auto') timer = setTimeout(paintEmoji, 160)
  }
  form.elements.title.addEventListener('input', refresh)
  source.addEventListener('input', refresh)
  editor?.on('update', refresh)
  paintEmoji()
  return {
    markdown, emoji: () => picker.dataset.choice,
    selection: () => {
      const { from, to } = editor.state.selection
      return editor.state.doc.textBetween(from, to, ' ')
    },
    beforeCursor: () => {
      const { $from } = editor.state.selection
      return $from.parent.textBetween(0, $from.parentOffset)
    },
    onSelection: fn => editor?.on('selectionUpdate', fn),
    destroy: () => { clearTimeout(timer); editor?.destroy() }
  }
}
