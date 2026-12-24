import test from 'node:test'
import assert from 'node:assert/strict'
import { emojis, noteEmoji, singleEmoji } from '../src/note-emoji.js'
import { recordValue } from '../mcp/records.mjs'

test('تجاهل التشكيل وأولوية العنوان والعبارات العربية والإنجليزية', () => {
  assert.equal(noteEmoji({title:'مراجعة لِلاخْتِبار', markdown:'اختبارات'}), '📝')
  assert.equal(noteEmoji({title:'لِلْجَامِعَةِ', markdown:'قهوة ورياضة'}), '🎓')
  assert.equal(noteEmoji({title:'الذكاء الاصطناعي'}), '🧠')
  assert.equal(noteEmoji({title:'**Machine Learning**'}), '🧠')
  assert.equal(noteEmoji({title:'ملخص', markdown:'## جلسة\n- القهوة'}), '☕')
  assert.equal(noteEmoji({id:'abc',title:'ملخص'}),noteEmoji({id:'abc',markdown:'https://example.com/gym'}))
})

test('اختيار رمز واحد أو إخفاؤه حتى عند تغير العنوان', () => {
  for (const value of [...emojis, '🇸🇦', '👩🏽‍💻', '1️⃣']) assert.ok(singleEmoji(value),value)
  for (const value of ['☕☕', 'نص', 'A', '', '<img>', null]) assert.equal(singleEmoji(value), false)
  assert.equal(noteEmoji({title:'اختبار',emoji:'hidden'}),'')
  assert.equal(noteEmoji({title:'اختبار',emoji:'🧩'}),'🧩')
  assert.equal(noteEmoji({title:'اختبار',emoji:'auto'}),'📝')
})

test('يحافظ MCP على الرمز المختار ويتوافق مع الملاحظات القديمة', () => {
  const old = recordValue('notes', {title:'رحلة'})
  assert.equal(noteEmoji(old),'✈️')
  const edited = recordValue('notes', {emoji:'🌴'},old)
  assert.equal(recordValue('notes', {title:'قهوة'}, edited).emoji,'🌴')
  assert.equal(noteEmoji(recordValue('notes', {emoji:'hidden'},edited)),'')
  assert.throws(() => recordValue('notes',{emoji:'✅✅'},old))
})
