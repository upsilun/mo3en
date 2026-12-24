import { z } from 'zod'
import { singleEmoji } from '../src/note-emoji.js'
import { addDays, monthEnd, weekStart } from '../src/dates.js'

export const identifier = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/)
export const title = z.string().trim().min(1).max(120)
const date = z.iso.date().describe('Gregorian YYYY-MM-DD, interpreted in the planner city')
const optionalDate = z.union([date, z.literal('')])
const common = {
  title,
  start: date,
  category: z.union([identifier, z.literal('')]).describe('Category ID from list_categories, or empty to clear'),
  repeat: z.enum(['once', 'daily', 'weekly', 'monthly']),
  repeatStart: optionalDate,
  repeatEnd: optionalDate,
  repeatDays: z.array(z.number().int().min(0).max(6)).max(7).describe('Sunday=0 through Saturday=6'),
  repeatDate: z.number().int().min(0).max(31).describe('Monthly day, 0 means the starting day')
}
export const recordFields = {
  tasks: {
    ...common, end: optionalDate.describe('Inclusive deadline, empty for an open recurring task'),
    mode: z.enum(['day', 'week', 'month', 'custom'])
  },
  reminders: {
    ...common, time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^$/).describe('Local HH:mm. Empty means all day'),
    type: z.string().trim().max(24).describe('Arabic reminder type, such as اجتماع or اختبار')
  },
  notes: {
    category: common.category,
    title, markdown: z.string().max(50000), size: z.enum(['small', 'medium', 'large']),
    linkedIds: z.array(identifier).max(50).refine(ids => new Set(ids).size === ids.length)
      .describe('Only on explicit user request. Replace the note links with this full list of existing task and reminder IDs. [] unlinks all without deleting items. Omit to preserve.'),
    emoji: z.string().max(48).refine(v => v === 'hidden' || v === 'auto' || singleEmoji(v))
      .describe('One emoji, auto for local suggestions, or hidden to show no icon')
  }
}

export function recordValue(kind, changes, previous) {
  const fields = recordFields[kind]
  const data = z.strictObject(fields).partial().parse(changes)
  if (!Object.keys(data).length) throw new Error('Provide at least one field to change.')
  if (!previous && !data.title) throw new Error('Provide a title.')
  if (kind === 'notes') {
    const updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1)
    return { markdown: '', size: 'medium', opens: 0, ...previous, ...data, updatedAt }
  }
  const task = kind === 'tasks'
  const record = {
    kind, category: '', repeat: 'once', repeatDays: [], repeatDate: 0, repeatStart: '', repeatEnd: '',
    ...(task ? { mode: 'day', completed: {}, end: '' } : { time: '', type: '', calendar: 'gregorian' }),
    ...previous, ...data
  }
  if (!record.start || !record.title) throw new Error('Title and start are required.')
  if (task) {
    if (data.mode === 'day' && data.end === undefined && previous?.mode !== 'day') record.end = ''
    if (data.start && previous?.mode === 'day' && previous.start === previous.end && data.end === undefined) {
      record.end = record.start
    }
    if (data.end && data.mode === undefined && data.end !== record.start) record.mode = 'custom'
    if (record.mode === 'week' && (!previous || data.mode || data.start)) {
      record.start = weekStart(record.start)
      record.end = addDays(record.start, 6)
    } else if (record.mode === 'month' && (!previous || data.mode || data.start)) {
      record.start = record.start.slice(0, 8) + '01'
      record.end = monthEnd(record.start)
    } else if (record.mode === 'day' && record.repeat === 'once') {
      record.end = record.start
    } else if (record.mode === 'custom' && !record.end) {
      throw new Error('A custom period requires an end date.')
    }
    if (record.end && record.end < record.start) throw new Error('End must be on or after start.')
  }
  if (record.repeat !== 'weekly') record.repeatDays = []
  if (record.repeat !== 'monthly') record.repeatDate = 0
  if (record.repeat === 'once') record.repeatStart = record.repeatEnd = ''
  if (new Set(record.repeatDays).size !== record.repeatDays.length) throw new Error('Choose distinct weekdays.')
  const first = record.repeatStart || record.start
  if (first < record.start || (record.end && first > record.end) || (record.repeatEnd && first > record.repeatEnd)) {
    throw new Error('Invalid repetition period.')
  }
  return record
}
