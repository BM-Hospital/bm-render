/**
 * What the viewer's own build does to its Tailwind stylesheet with a PostCSS step
 * (packages/viewer/main/build/shadow-stylesheet.ts), done when the sheet is made, since an app's
 * build doesn't have that step:
 *
 *   - Browsers ignore `@property` inside a shadow root, so a registered property never gets its
 *     initial value and every utility that reads one draws nothing (`border-*`, shadows, rings).
 *     Tailwind writes the same defaults as plain declarations behind an `@supports` that only
 *     browsers without `@property` match; here every browser needs them, so the guard goes.
 *   - `rem` follows the page's `html { font-size }`: every `rem` becomes px at 16px each, so the
 *     viewer has the same size on every page.
 */

const PX_PER_REM = 16;
const VERBATIM = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\))/gi;
const REM = /(^|[^\w.-])(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)rem(?![\w-])/gi;

/** `css` with every `rem` length in px. */
export function remToPx(css: string): string {
  return css
    .split(VERBATIM)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(REM, (_match, before: string, number: string) => {
            const px = Math.round(Number(number) * PX_PER_REM * 1e4) / 1e4;
            return `${before}${px}px`;
          }),
    )
    .join('');
}

/** Lift the rules inside `@layer properties { @supports (…) { … } }` out of the `@supports`. */
export function unwrapPropertyDefaults(sheet: CSSStyleSheet): void {
  for (const rule of Array.from(sheet.cssRules)) {
    if (!(typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule)) continue;
    if (rule.name !== 'properties') continue;
    for (let index = rule.cssRules.length - 1; index >= 0; index--) {
      const inner = rule.cssRules[index];
      if (!(inner instanceof CSSSupportsRule)) continue;
      const lifted = Array.from(inner.cssRules, (each) => each.cssText);
      rule.deleteRule(index);
      for (let at = lifted.length - 1; at >= 0; at--) rule.insertRule(lifted[at], index);
    }
  }
}
