// יעד: app/src/lib/error-logging/error-boundary.tsx
//
// הקובץ של רות מהסקיל error-handling-doctrine, כמו שהוא, עם שני שינויים לקורס:
//   1. כפתורים רגילים (<button>) עם הסגנון של המערכת, במקום רכיב הכפתור של shadcn
//      שאין במערכות של הקורס. ⚠️ את שמות הסגנונות (className) לוקחים מהכפתורים
//      שכבר יש במערכת, ומסקיל המותג.
//   2. "נסי שוב" בלשון נקבה, כמו שאר ההודעות במערכת. (אצל רות: "נסו שוב".)
//
// קריסת רינדור של React אינה נתפסת ע"י window.onerror — צריך class component
// עם getDerivedStateFromError. בלי זה, קריסה בדף אחד מציגה מסך לבן ואינה
// נרשמת בשום מקום.
//
// חיווט: לעטוף את המסכים **בתוך** המסגרת (בתוך <main>, מתחת לתפריט), לא סביבה —
// כך שקריסת מסך משאירה את הפס העליון והתפריט שמישים. ו-key לפי הכתובת, כדי
// שמעבר למסך אחר בתפריט יחזיר את המסך החדש ולא ישאיר את ההודעה:
//   <ErrorBoundary key={path} source="app_shell">{המסכים}</ErrorBoundary>

import { Component, type ErrorInfo, type ReactNode } from "react";
import { logError } from "./log-error";

type Props = {
  children: ReactNode;
  /** מזהה את מקום הקריסה ביומן. ברירת מחדל: react_error_boundary. */
  source?: string;
  fallback?: ReactNode;
};

type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error);
    try {
      void logError({
        source: this.props.source ?? "react_error_boundary",
        level: "error",
        error,
        context: {
          mechanism: "react_error_boundary",
          componentStack: info.componentStack?.slice(0, 4000),
        },
      });
    } catch {
      /* logging must never break the fallback */
    }
  }

  reset = (): void => this.setState({ error: null });

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    // ⚠️ className: לפי הסגנונות של המערכת (כאן השמות של מערכת הדמו בקורס).
    return (
      <div dir="rtl" className="error-fallback" role="alert">
        <h2>משהו השתבש</h2>
        <p>אירעה שגיאה בלתי צפויה בעמוד זה. השגיאה תועדה במערכת. אפשר לנסות שוב או לרענן את הדף.</p>
        <div className="error-fallback-actions">
          <button type="button" className="btn btn-primary" onClick={this.reset}>
            נסי שוב
          </button>
          <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
            רענון הדף
          </button>
        </div>
      </div>
    );
  }
}
