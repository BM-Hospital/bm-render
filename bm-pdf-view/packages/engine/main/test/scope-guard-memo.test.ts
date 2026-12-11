/**
 * ScopeGuard memoizes its scope answers (the viewer asks `can`/`allows`
 * thousands of times a second while scrolling); a change of the PDF bits or
 * of the protection must drop them.
 */
import { describe, expect, test } from 'vitest';
import { ScopeGuard } from '../src/scope/ScopeGuard';
import { buildHandleScopeContext } from '../src/scope/buildHandleScopeContext';

const PRINT = 1 << 2;

const guardOf = (scope: string[], bits: number | null) =>
  new ScopeGuard(buildHandleScopeContext({ scope, pdfPermissionsBits: bits }));

describe('ScopeGuard memo', () => {
  test('computes an answer once per key', () => {
    const guard = guardOf(['doc.render'], 0);
    let calls = 0;
    const compute = () => {
      calls += 1;
      return true;
    };
    expect(guard.memoized('k', compute)).toBe(true);
    expect(guard.memoized('k', compute)).toBe(true);
    expect(calls).toBe(1);
    // false answers are kept too
    expect(guard.memoized('f', () => false)).toBe(false);
    expect(guard.memoized('f', () => true)).toBe(false);
  });

  test('can() answers follow new PDF bits after an unlock', () => {
    const guard = guardOf(['doc.render', 'pdf.permissions'], 0);
    expect(guard.can('doc.print')).toBe(false);
    expect(guard.can('doc.print')).toBe(false);
    guard.setPdfPermissions(PRINT);
    expect(guard.can('doc.print')).toBe(true);
    guard.setPdfPermissions(0);
    expect(guard.can('doc.print')).toBe(false);
  });

  test('setPdfPermissions and setProtection drop memoized answers', () => {
    const guard = guardOf(['doc.render'], 0);
    guard.memoized('k', () => true);
    guard.setPdfPermissions(0);
    expect(guard.memoized('k', () => false)).toBe(false);
    guard.setProtection(null);
    expect(guard.memoized('k', () => true)).toBe(true);
  });

  test('scope answers match an unmemoized guard', () => {
    const scope = ['doc.render', 'doc.text.select', 'pdf.permissions'];
    const memo = guardOf(scope, PRINT);
    for (const cap of ['doc.render', 'doc.print', 'doc.text.copy', 'doc.pages.modify'] as const) {
      const fresh = guardOf(scope, PRINT).can(cap);
      expect(memo.can(cap)).toBe(fresh);
      expect(memo.can(cap)).toBe(fresh);
    }
  });
});
