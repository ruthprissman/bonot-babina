// יעד: app/src/i18n/messages/index.ts
//
// כל קבצי המילון, במקום אחד. השם כאן הוא החלק הראשון של שם הטקסט:
// common.save, clients.title, today.lateDays.other.
// ⚠️ כל קובץ מילון חדש נרשם כאן. קובץ שלא נרשם, השמות שלו לא קיימים (שגיאת קומפילציה).

import { common } from './common'

export const messages = {
  common,
} as const
