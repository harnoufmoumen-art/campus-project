const STRONG_RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const STRONG_LTR = /[A-Za-z\u00C0-\u024F]/;

/** Direction of the first strong character (HTML dir="auto" semantics). */
export function detectDir(text: string | undefined | null): 'rtl' | 'ltr' | null {
  for (const ch of text ?? '') {
    if (STRONG_RTL.test(ch)) return 'rtl';
    if (STRONG_LTR.test(ch)) return 'ltr';
  }
  return null;
}

/** Unicode FSI…PDI isolation (RN has no <bdi>): keeps "B204" in "القاعة B204" in place. */
export const isolate = (s: string | null | undefined) => (s ? `\u2068${s}\u2069` : '');
