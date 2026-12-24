// Local vocabulary. Multi-word phrases outrank their individual words.
const vocabulary = `
🎓 جامعة جامعيه جامعي تخرج مشروع_التخرج كلية بكالوريوس ماجستير دكتوراه تدريب_تعاوني university campus graduation
📚 دراسة مذاكرة مواد مراجعة دروس منهج مذاكرتي تعليم study studying revision
📝 اختبار اختبارات امتحان امتحانات كويز فاينل ميدترم اسئلة اجوبة واجب واجبات quiz exams exam test homework
🏫 مدرسة مدارس فصل حصة school
👨‍🏫 محاضرة محاضرات دكتور استاذ معلم lecture lectures teaching
📖 كتاب كتب قراءة رواية مكتبة اقتباسات قرآن سورة حفظ book books reading quran
🔬 بحث ابحاث مختبر تجربة تجارب علوم research science lab
🧬 احياء وراثة جينات biology dna
🧮 رياضيات حساب تفاضل تكامل الجبر احصاء math maths calculus statistics
⚛️ فيزياء طاقة ذرات physics
🧪 كيمياء تفاعل chemistry
🌐 لغة لغات ترجمة انجليزي فرنسي vocabulary language english translation
📜 تاريخ حضارة history
🧠 تعلم ذاكرة تركيز ذكاء_اصطناعي machine_learning brain learning
💻 برمجة كود مبرمج تطوير تطبيق موقع ويب جافا بايثون code coding software programming python javascript rust html css web react
🤖 روبوت ذكاء وكيل وكلاء بوت ai agent agents mcp llm gpt bot
🛠️ اصلاح صيانة ادوات اعداد تثبيت تجهيز setup tools repair
🐛 خطأ اخطاء عطل مشاكل مشكلة bug bugs debug debugging fix
🗃️ بيانات قاعدة_بيانات قواعد_البيانات database data sql firebase firestore
🔐 حماية امان تشفير خصوصية امن امن_سيبراني security privacy password cyber
📡 شبكات شبكة راوتر اتصال انترنت انترنت_الاشياء wifi iot network networks
☁️ سحابة استضافة سيرفر خادم cloud server hosting
🐙 مستودع قيت جيت github git repo
🚀 اطلاق نشر اصدار تحديث ريادة launch release deployment deploy startup
📱 جوال هاتف ايفون اندرويد موبايل ios android mobile iphone flutter
🖥️ كمبيوتر حاسب حاسوب شاشة ويندوز desktop windows pc monitor
🎨 تصميم الوان شعار رسم فن هوية لوقو رسومات design logo art figma ui ux
📷 تصوير كاميرا صور صورة فوتوغرافي camera photography photos
🎬 فيلم افلام مسلسل مسلسلات سينما مونتاج فيديو movies movie film video cinema
🎵 اغاني اغنية موسيقى عزف music song songs playlist
🎙️ صوت تسجيل بودكاست podcast audio voice
🎮 العاب لعب لعبة بلايستيشن قيمز gaming games game playstation
🧩 الغاز تحدي حل لغز puzzle
💡 فكرة افكار اقتراح اقتراحات الهام ابتكار ideas idea brainstorm inspiration
💼 عمل شغل دوام وظيفة وظائف شركة مهني اعمال work job jobs career business
📄 سيرة ذاتية سيرة_ذاتية مستند وثيقة عقد اوراق cv resume documents
🤝 اجتماع اجتماعات مقابلة لقاء مقابلات شراكة meeting meetings interview sync
👥 فريق زملاء عملاء عميل فريق_العمل team clients customer
📊 عرض تقديمي شرائح تحليل تقرير تقارير نتائج مشروع مشاريع احصائيات استبيان presentation slides report project analytics
📈 استثمار اسهم تداول نمو مبيعات تسويق ارباح stocks sales marketing growth
💰 ميزانية راتب فلوس مال مصاريف مصروفات ادخار توفير مصروف ديون ريال مالية money budget salary finance expenses
🧾 فاتورة فواتير رسوم مدفوعات سداد اشتراك bill bills invoice subscriptions
💳 بنك بطاقة حساب_بنكي تحويل بنكي bank payment
📧 ايميل بريد رسائل رسالة email mail inbox
☎️ مكالمة اتصال اتصالات تواصل call phone contacts
📅 موعد مواعيد تقويم جدول رزنامة اسبوع شهر غدا calendar schedule appointment dates
⏰ تذكير تنبيه منبه وقت ساعة reminder alarm timer
✅ مهام مهمة انجاز انجازات انجز قائمة_المهام todo tasks checklist done
🎯 هدف اهداف خطة تخطيط خطط سنوية goals goal plan planning roadmap
📌 مهم اولوية اولويات ضروري pinned important priority
⚡ عاجل طارئ فوري urgent asap
✍️ كتابة مقال مقالات قصة تدوين قصيدة شعر نصوص writing blog draft
📓 يوميات يومي مذكرات ملاحظة ملاحظات خواطر journal diary notes note
🛒 مشتريات مقاضي سوبرماركت بقالة تسوق سوق شراء shopping groceries supermarket
🍳 طبخ وصفة وصفات مطبخ فطور بيض طبخة cooking recipe recipes breakfast
🍽️ مطعم مطاعم اكل وجبة عشاء غداء غدا_العمل وجبات طعام food lunch dinner restaurant
☕ قهوة كوفي مقهى بن قهوتي coffee cafe espresso
🍵 شاي ماتشا tea matcha
🍰 حلى حلوى حلويات كيك كيكة مخبز cake dessert baking
🍕 بيتزا pizza
🍔 برجر burger
🥗 حمية رجيم دايت تغذية سعرات سلطة diet nutrition calories
💧 شرب ماء موية مياه ترطيب water hydration
🏋️ نادي تمرين تمارين جيم حديد لياقة عضلات رياضة gym workout exercise fitness
🏃 ركض جري مشي خطوات ماراثون run running walk steps
⚽ مباراة مباريات كورة كرة كرة_القدم دوري بطولة football soccer match
🏊 سباحة مسبح swimming
🚴 دراجة سيكل bike cycling
🩺 صحة مستشفى عيادة طبيب كشف فحص علاج تحاليل طبي health clinic hospital doctor
🦷 اسنان تقويم_اسنان dentist
💊 دواء ادوية فيتامينات صيدلية حبوب medicine meds pharmacy vitamins
😴 نوم راحة قيلولة sleep rest
🧘 تأمل استرخاء نفسية هدوء عادات روتين meditation habits routine
❤️ حب مشاعر قلب احب love feelings
🏠 منزل بيت شقة سكن منزلي ايجار عقار home house apartment rent
🧹 تنظيف ترتيب غسيل نظافة cleaning laundry
🪴 نبات زراعة حديقة نباتات ورد زرع garden plants
🐈 قط قطط قطة قطتي بسة cat cats
🐶 كلب كلاب dog dogs
👨‍👩‍👧‍👦 عائلة اهل اسرة امي ابوي عائلي الوالدين family parents
👶 طفل اطفال مولود رضيع baby kids
🎁 هدية هدايا عيدية gift gifts
🎂 ميلاد عيد_ميلاد birthday
🎉 حفل حفلة مناسبة مناسبات احتفال عيد party celebration eid
💍 زواج عرس خطوبة زفاف wedding marriage
🕌 صلاة صلوات مسجد اذان اقامة اذكار دعاء عبادة prayer prayers mosque
🕋 حج عمرة مكة طواف hajj umrah makkah
🌙 رمضان صيام افطار سحور تراويح ليل مساء ramadan fasting night
☀️ صباح شروق صيف شمس morning summer
❄️ شتاء ثلج برد شتوية snow winter
🌧️ مطر امطار طقس جو غيوم سحاب weather rain
✈️ سفر رحلة رحلات سياحة اجازة عطلة طيران مطار تذاكر مسافر سفرية سفرة flight travel trip vacation flights holiday
🧳 امتعة شنطة حقيبة حقائب شنط luggage packing
🏨 فندق حجز حجوزات فنادق hotel booking
🗺️ خريطة اماكن مدن وجهات مواقع maps places map
🏖️ بحر شاطئ جزيرة beach sea
🏕️ بر تخييم مخيم كشتة طلعة camping hiking
🚗 سيارة سيارتي سيارات قيادة بنزين طريق مشوار رخصة car driving fuel
🚆 قطار مترو مواصلات train metro
📦 شحنة طلبات توصيل طلب شحن طرد package delivery shipping order
🔑 مفتاح مفاتيح كلمة_المرور كلمات_المرور key keys
`.trim().split('\n')

function words(text) {
  return text.toLowerCase().normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').match(/[\p{L}\p{N}]+/gu) ?? []
}
const keywords = new Map()
export const emojis = vocabulary.map(line => {
  const [emoji, ...terms] = line.split(' ')
  for (const term of terms) keywords.set(words(term).join(' '), emoji)
  return emoji
})
const fallback = ['📝','✨','📌','🌿','💫','📒','📎','🪄','💡','🖋️','🪴','🌟']
const graphemes = new Intl.Segmenter('ar', { granularity: 'grapheme' })

export function singleEmoji(value) {
  if (typeof value !== 'string' || !value || value.length > 48) return false
  return /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)/u.test(value)
    && [...graphemes.segment(value)].length === 1
}

function variants(word) {
  if (!/^[ء-ي]/.test(word)) return [word]
  const stem = word.replace(/^(?:[وبفك]?ال|لل|و|ب|ل)(?=.{3})/, '')
  return stem === word ? [word] : [word, stem]
}

export function noteEmoji({ emoji, title = '', markdown = '', id = '' }) {
  if (emoji === 'hidden') return ''
  if (emoji && emoji !== 'auto' && singleEmoji(emoji)) return emoji
  const scores = new Map()
  function rank(text, weight) {
    const tokens = words(text).map(variants)
    const seen = new Set()
    for (const [i, token] of tokens.entries()) {
      for (const first of token) {
        const phrase = (tokens[i + 1] ?? []).map(second => keywords.get(first + ' ' + second)).find(Boolean)
        const hit = phrase || keywords.get(first)
        if (!hit || seen.has(first)) continue
        seen.add(first)
        scores.set(hit, (scores.get(hit) || 0) + weight * (phrase ? 4 : 1))
        break
      }
    }
  }
  rank(title, 8)
  rank(markdown.replace(/https?:\/\/\S+/g, ''), 1)
  let best, high = 0
  for (const [hit, score] of scores) {
    if (score > high) { high = score; best = hit }
  }
  // Stable per random note ID, even across devices and repeated renders.
  let seed = 0
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0
  return best ?? fallback[seed % fallback.length]
}
