/**
 * The React view of @bm-pdf-view/plugin-actions — the action engine's UI port.
 *
 * The plugin is DOM-free; opening tabs and printing are this layer's job.
 * `useActionsUiAdapter()` installs the browser-default adapter (the same
 * sanitizer + window.open the link layer uses; print = the browser dialog),
 * overridable per handler. Without it, `adapter`-routed actions (URI, Print)
 * report `no-adapter` diagnostics instead of executing.
 */

// One-line-per-feature: registration travels with the UI.
export * from '@bm-pdf-view/plugin-actions';
import { useEffect, useRef } from 'react';
import {
  ActionsToken,
  type ActionsCapability,
  type ActionUiAdapter,
} from '@bm-pdf-view/plugin-actions';
import { StageToken } from '@bm-pdf-view/plugin-stage/contract';
import type { EventHook } from '@bm-pdf-view/core';
import { createDefaultActionsUiAdapter } from '@bm-pdf-view/web';

import { useCapability, useCapabilityEvent, useOptionalCapability } from './runtime';
import { settingsHook } from './state';

/**
 * The actions capability (executeNamed, execute, dispatch, the settings) of
 * the surrounding `<DocumentScope>`'s document, else the active one. Outside
 * a document, the settings calls work and every other method throws
 * `not-ready`.
 */
export function useActions(): ActionsCapability {
  return useCapability(ActionsToken);
}

/** The actions settings (`policy`, `triggers`, `openSequence`, `javascript`), with or without a document. Takes a selector. */
export const useActionsSettings = settingsHook(ActionsToken);

/** Subscribe to one actions event for the mounted lifetime: `useActionsEvent((actions) => actions.onExecuted, handler)`. */
export function useActionsEvent<T>(
  select: (actions: ActionsCapability) => EventHook<T>,
  handler: (event: T) => void,
): void {
  useCapabilityEvent(ActionsToken, select, handler);
}

/** Override any subset of the default adapter policy. */
export type ActionsUiHandlers = Partial<ActionUiAdapter>;

/**
 * Install the UI adapter for the active document's action dispatcher. The
 * default policy — the origin×phase visibility matrix, sanitizeExternalUri
 * URI opens, browser print/alert fallbacks — is `@bm-pdf-view/web`'s
 * `createDefaultActionsUiAdapter`, written once for every binding; this
 * hook is React glue only (late-bound handlers, stage navigation,
 * identity-safe install/uninstall). The doc.print authority gate is
 * upstream (the actions plugin) and not overridable.
 */
export function useActionsUiAdapter(handlers?: ActionsUiHandlers): void {
  const actions = useOptionalCapability(ActionsToken);
  const stage = useOptionalCapability(StageToken);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!actions) return;
    const adapter: ActionUiAdapter = createDefaultActionsUiAdapter({
      overrides: () => handlersRef.current,
      goToPage: (page) => stage?.goToPage(page),
    });
    return actions.setUiAdapter(adapter);
  }, [actions, stage]);
}
