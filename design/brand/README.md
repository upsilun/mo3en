# الهوية البصرية لمعين

© 2026 upsilun. ملفات الهوية البصرية مخصّصة لمعين. راجع [إشعار الحقوق](../../NOTICE) قبل استخدام الاسم أو الشعار في منتجك.

النجمة ذات الأطراف الستة واللمعة المفرّغة في الوسط هي الرمز الرسمي. استخدم النسخة المربّعة لأيقونة التطبيق والنسخة الحرّة داخل التصاميم. اترك الفراغ في الوسط شفافًا، وحافظ على نسبة 1 إلى 1 للرمز.

| الاستخدام | على خلفية فاتحة | على خلفية داكنة |
| --- | --- | --- |
| أيقونة بإطار | [SVG](icon-dark.svg) · [PNG](icon-dark.png) | [SVG](icon-light.svg) · [PNG](icon-light.png) |
| نجمة بدون إطار | [SVG](star-black.svg) · [PNG](star-black.png) | [SVG](star-white.svg) · [PNG](star-white.png) |
| الشعار والاسم بإطار | [PNG](wordmark-dark.png) | [PNG](wordmark-light.png) |
| الشعار والاسم بدون إطار | [PNG](wordmark-plain.png) | [PNG](wordmark-inverse.png) |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="wordmark-light.png"><img src="wordmark-dark.png" width="330" alt="معين"></picture></p>

الخط Rubik بوزن 780 للاسم. اللون الداكن `#1B1B1F` والفاتح `#FFFFFF`. ملفات النجمة والأيقونة النقطية بدقة 1024 × 1024. يتوفر [ملف ويندوز](../../src-tauri/icons/icon.ico) بعدة مقاسات داخله.

لتحديث رسم النجمة عدّل [المصدر الهندسي](../../scripts/brand.mjs) وشغّل `node scripts/brand.mjs` من جذر المشروع بعد تثبيت الحزم. يولّد السكربت الرموز الأربعة بصيغتي SVG وPNG وأيقونات الويب وTauri. حدّث صور الاسم والغلاف ولقطات الواجهة منفصلة عند تغيّر الهوية.
