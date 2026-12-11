// @vitest-environment happy-dom
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import type { Kernel } from '@bm-pdf-view/core';
import { KernelProvider, useKernelSubscribe } from '../src/runtime';

/**
 * The kernel's change stream as React components subscribe to it: changes made
 * in one task reach the listeners once, in a microtask, instead of once each.
 */

function fakeKernel() {
  const listeners = new Set<() => void>();
  const kernel = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Kernel;
  return { kernel, listeners, change: () => [...listeners].forEach((listener) => listener()) };
}

function subscribeOf(kernel: Kernel) {
  const wrapper = ({ children }: { children?: React.ReactNode }) => (
    <KernelProvider kernel={kernel}>{children}</KernelProvider>
  );
  return renderHook(() => useKernelSubscribe(), { wrapper }).result.current;
}

const actFlag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const withoutAct = async (run: () => Promise<void>) => {
  const before = actFlag.IS_REACT_ACT_ENVIRONMENT;
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await run();
  } finally {
    actFlag.IS_REACT_ACT_ENVIRONMENT = before;
  }
};

afterEach(cleanup);

describe('useKernelSubscribe', () => {
  it('is one subscription per kernel, shared by every caller', () => {
    const { kernel, listeners } = fakeKernel();
    const first = subscribeOf(kernel);
    const second = subscribeOf(kernel);
    expect(second).toBe(first);
    const offA = first(() => {});
    const offB = first(() => {});
    expect(listeners.size).toBe(1);
    offA();
    expect(listeners.size).toBe(1);
    offB();
    expect(listeners.size).toBe(0);
  });

  it('coalesces the changes of one task into one call per listener', async () => {
    await withoutAct(async () => {
      const { kernel, change } = fakeKernel();
      const subscribe = subscribeOf(kernel);
      let a = 0;
      let b = 0;
      subscribe(() => (a += 1));
      subscribe(() => (b += 1));
      change();
      change();
      change();
      expect([a, b]).toEqual([0, 0]);
      await Promise.resolve();
      expect([a, b]).toEqual([1, 1]);
      change();
      await Promise.resolve();
      expect([a, b]).toEqual([2, 2]);
    });
  });

  it('skips a listener that unsubscribed before the flush', async () => {
    await withoutAct(async () => {
      const { kernel, change } = fakeKernel();
      const subscribe = subscribeOf(kernel);
      let calls = 0;
      const off = subscribe(() => (calls += 1));
      subscribe(() => {});
      change();
      off();
      await Promise.resolve();
      expect(calls).toBe(0);
    });
  });

  it('notifies synchronously under act(), as tests expect', () => {
    actFlag.IS_REACT_ACT_ENVIRONMENT = true;
    const { kernel, change } = fakeKernel();
    const subscribe = subscribeOf(kernel);
    let calls = 0;
    subscribe(() => (calls += 1));
    change();
    change();
    expect(calls).toBe(2);
  });
});
