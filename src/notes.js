import { Marked } from 'marked'
import DOMPurify from 'dompurify'
import { gregorian } from './dates.js'
import { escaped as e, icon } from './ui.js'
import { actionRow, errorField } from './forms.js'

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

export function notesPanel(notes) {
  const sorted = [...notes].sort((a, b) => b.opens - a.opens || sizeRank[b.size] - sizeRank[a.size]
    || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
  return `<div class="panel-heading">
    <button type="button" data-action="note-new" class="button primary">${icon('plus')}ملاحظة جديدة</button>
  </div>
  <div class="notes-grid">${sorted.map(note => `<article class="note-card" data-size="${note.size}">
    <h3><button type="button" data-action="note-open" data-id="${e(note.id)}">${e(note.title)}</button></h3>
    <div class="note-prose" aria-hidden="true">${preview(note.markdown)}</div>
    <footer><time datetime="${new Date(note.updatedAt).toISOString()}">${gregorian(new Date(note.updatedAt), { day: 'numeric', month: 'long' })}</time>${icon('notebook-pen')}</footer>
  </article>`).join('')}</div>`
}

export function noteForm(note) {
  const size = note?.size ?? 'medium'
  return `<form class="form note-form" data-form="note" data-id="${e(note?.id)}">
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
    <div class="note-options">
      <fieldset><legend>حجم البطاقة</legend>
        <div class="chips">${Object.entries(sizes).map(([value, label]) => `<label><input type="radio" name="size" value="${value}" ${size === value ? 'checked' : ''}><span class="chip">${label}</span></label>`).join('')}</div>
      </fieldset>
      <button type="button" data-source class="text-button" aria-pressed="false">عرض Markdown</button>
    </div>
    <div class="note-confirm" hidden>
      <span>حذف الملاحظة؟</span>
      <button class="button" type="button" data-action="cancel-note-delete">تراجع</button>
      <button class="button danger" type="button" data-action="delete-note">تأكيد الحذف</button>
    </div>
    ${errorField}${actionRow('حفظ', note?.id)}
  </form>`
}

export async function mountEditor(form) {
  const [{ Editor }, { StarterKit }, { Markdown }, { TaskItem, TaskList }] = await Promise.all([
    import('@tiptap/core'), import('@tiptap/starter-kit'), import('@tiptap/markdown'), import('@tiptap/extension-list')
  ])
  if (!form.isConnected) return
  const source = form.elements.markdown
  const visual = form.querySelector('.note-visual')
  const toolbar = form.querySelector('.note-tools')
  const toggle = form.querySelector('[data-source]')
  const url = form.elements.url
  const linkPanel = form.querySelector('.note-link')
  const error = form.querySelector('.form-error')
  let changed = false
  const editor = new Editor({
    element: visual, content: source.value, contentType: 'markdown',
    extensions: [StarterKit.configure({ link: { openOnClick: false, autolink: false } }), TaskList, TaskItem.configure({ nested: true }), Markdown],
    editorProps: { attributes: { role: 'textbox', 'aria-label': 'نص الملاحظة', 'aria-multiline': 'true', dir: 'rtl' } },
    onUpdate: () => { changed = true }
  })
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
  function markdown() {
    return source.hidden && changed ? editor.getMarkdown() : source.value
  }
  toggle.addEventListener('click', () => {
    hideLink()
    const showSource = source.hidden
    if (showSource) source.value = markdown()
    else {
      editor.commands.setContent(source.value, { contentType: 'markdown', emitUpdate: false })
      changed = false
    }
    visual.hidden = toolbar.hidden = showSource
    source.hidden = !showSource
    toggle.setAttribute('aria-pressed', showSource)
    toggle.textContent = showSource ? 'العودة للمحرر' : 'عرض Markdown'
    if (showSource) source.focus()
    else editor.commands.focus()
  })
  return { markdown, destroy: () => editor.destroy() }
}
