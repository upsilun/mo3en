import test from 'node:test'
import assert from 'node:assert/strict'
import { categoriesFor, importableCategories } from '../src/categories.js'
import { taskColumn, taskRows } from '../src/tasks.js'
import { recordValue } from '../mcp/records.mjs'

test('تعديل النص يحفظ روابط الملاحظة وفكها لا يتطلب تغيير العناصر', () => {
  const original = recordValue('notes', {title:'المشروع',linkedIds:['task_1','reminder_2']})
  const edited = recordValue('notes',{markdown:'ملخص'},original)
  assert.deepEqual(edited.linkedIds,original.linkedIds)
  assert.deepEqual(recordValue('notes',{linkedIds:[]},edited).linkedIds,[])
  for (const linkedIds of [['one','one'],['../other'],Array.from({length:51},(_,i)=>String(i))]) {
    assert.throws(() => recordValue('notes',{linkedIds},original))
  }
  assert.equal('linkedIds' in recordValue('notes',{title:'عادية'}),false)
})

test('تُفصل التصنيفات الجديدة ويستمر ظهور التصنيفات القديمة حيث استُخدمت', () => {
  const state = {
    categories: [
      { id: 'a', title: 'الجامعة' }, { id: 'b', title: 'العمل' }, { id: 'c', title: 'السفر' },
      { id: 'd', title: 'القراءة', kind: 'reminders' }, { id: 'e', title: 'المنزل', kind: 'tasks' }
    ],
    items: [
      { kind: 'tasks', category: 'a' }, { kind: 'reminders', category: 'a' },
      { kind: 'tasks', category: 'b' }
    ]
  }
  const ids = records => records.map(record => record.id)
  assert.deepEqual(ids(categoriesFor(state, 'tasks')), ['a', 'b', 'e'])
  assert.deepEqual(ids(categoriesFor(state, 'reminders')), ['a', 'c', 'd'])
  assert.deepEqual(ids(importableCategories(state, 'tasks')), ['c', 'd'])
  assert.deepEqual(ids(importableCategories(state, 'reminders')), ['b', 'e'])
  state.categories.push({ id: 'f', title: 'القراءة', kind: 'tasks' })
  assert.deepEqual(ids(importableCategories(state, 'tasks')), ['c'])
})

test('تراعي الأعمدة بداية المهمة ونهايتها وإنجازها حتى إذا امتدت عبر شهرين', () => {
  const today = '2027-01-31'
  const tasks = [
    { id: 'ongoing', start: '2027-01-29', end: today, repeat: 'daily' },
    { id: 'tomorrow', start: '2027-02-01', end: '2027-02-05' },
    { id: 'future', start: '2027-02-03' }, { id: 'late', start: '2027-01-30' },
    { id: 'finished', start: today, completed: { task: true } }
  ]
  const rows = taskRows(tasks, '', today, true)
  assert.deepEqual(Object.fromEntries(rows.map(row => [row.item.id, taskColumn(row, today)])), {
    ongoing: 'today', tomorrow: 'tomorrow', future: 'upcoming', late: 'past', finished: 'past'
  })
  assert.equal(taskRows(tasks, '', today).length, 4)
  assert.equal(taskRows(tasks, '2027-02-05', today, true).length, 1)
})

test('تعديلات الوكيل تحفظ حالة الإنجاز ونطاق المهمة والملاحظة وتتحقق من التواريخ', () => {
  const task = recordValue('tasks', { title: 'مراجعة', start: '2027-03-07', end: '2027-03-13', repeat: 'weekly', repeatDays: [0, 3] })
  assert.equal(task.mode, 'custom')
  const renamed = recordValue('tasks', { title: 'مراجعة العرض' }, { ...task, completed: { task: true } })
  assert.equal(renamed.completed.task, true)
  assert.equal(renamed.end, '2027-03-13')
  assert.deepEqual(renamed.repeatDays, [0, 3])
  assert.throws(() => recordValue('tasks', { start: '2027-02-29' }, task))
  assert.throws(() => recordValue('tasks', { end: '2027-03-01' }, task))
  assert.throws(() => recordValue('tasks', { kind: 'reminders' }, task))
  const note = recordValue('notes', { title: 'اجتماع', markdown: '**اليوم**' })
  const resized = recordValue('notes', { size: 'large' }, { ...note, opens: 7 })
  assert.equal(resized.opens, 7)
  assert.equal(resized.markdown, note.markdown)
  assert.ok(resized.updatedAt > note.updatedAt)
  const recurring = recordValue('reminders', { title: 'درس', start: '2027-03-07', repeat: 'weekly', repeatDays: [1, 2] })
  assert.deepEqual(recordValue('reminders', { repeat: 'once' }, recurring).repeatDays, [])
})
