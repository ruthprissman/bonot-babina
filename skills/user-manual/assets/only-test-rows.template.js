// לא מועתק למערכת. Claude מדביק את הפונקציה בכלי של Playwright שמריץ קוד בדף
// (browser_evaluate), לפני צילום של מסך שאי אפשר לסנן בו רק את רשומות הבדיקה.
//
// מה היא עושה: מסתירה, רק בדפדפן של הצילום ורק עד הרענון הבא, כל שורה או כרטיס במסך
// שאין בהם את הסימן של רשומות בדיקה. שום דבר לא משתנה בקוד, במסד או אצל אחרות.
// מחזירה רק מספרים: כמה נשארו, וכמה הוסתרו. בלי טקסט מהמסך.
//
// ⚠️ ROWS: הבוררים של השורות והכרטיסים במסך הזה (למשל 'tbody tr', '.reminder-item').
//    כל רשימה במסך, גם רשימה משנית בצד. Claude לוקח אותם מהקוד של המסך.
// ⚠️ MARK: מה שמסמן רשומת בדיקה. בדרך כלל 'בדיקה' (השם מתחיל במילה הזו).

() => {
  const ROWS = ['tbody tr'] // ⚠️
  const MARK = 'בדיקה' // ⚠️
  let shown = 0
  let hidden = 0
  for (const selector of ROWS) {
    for (const el of document.querySelectorAll(selector)) {
      if ((el.textContent || '').includes(MARK)) {
        shown++
      } else {
        el.style.setProperty('display', 'none', 'important')
        hidden++
      }
    }
  }
  return { shown, hidden }
}
