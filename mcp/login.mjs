import { input, password } from '@inquirer/prompts'
import { login, logout } from './session.mjs'

try {
  if (process.argv.includes('--logout')) {
    await logout()
    console.log('حُذفت جلسة معين الخاصة بالوكيل من مخزن النظام.')
  } else {
    const email = await input({ message: 'بريد حساب معين' })
    const secret = await password({ message: 'كلمة المرور', mask: '*' })
    await login(email.trim(), secret)
    console.log('تم ربط معين. يمكنك الآن تشغيل الوكيل.')
  }
} catch (error) {
  console.error('تعذّر إتمام الربط. تحقّق من بيانات الحساب ومخزن بيانات الاعتماد.', error.code ?? '')
  process.exitCode = 1
}
