import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';

import { cn } from '@/lib/bm-pdf-view/utils';

/** A row of viewer controls. Restyle it with `className`; the colors are the app's shadcn tokens. */
export function Toolbar({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="toolbar"
      className={cn(
        'bg-background text-foreground flex h-11 shrink-0 items-center gap-1 border-b px-2 text-sm',
        className,
      )}
      {...props}
    />
  );
}

/** Controls that belong together, kept on one line. */
export function ToolbarGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="group" className={cn('flex items-center gap-0.5', className)} {...props} />;
}

/** A thin line between groups. */
export function ToolbarSeparator({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" aria-orientation="vertical" className={cn('bg-border mx-1 h-5 w-px', className)} {...props} />;
}

/** Pushes what follows to the end of the toolbar. */
export function ToolbarSpacer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex-1', className)} {...props} />;
}

export interface ToolbarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Pressed state, for toggles (a tool, a panel). */
  active?: boolean;
}

/** An icon button. Give it an `aria-label` (or a `title`) when it shows only an icon. */
export function ToolbarButton({ className, active, type = 'button', ...props }: ToolbarButtonProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      data-active={active || undefined}
      className={cn(
        'text-foreground inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 text-sm transition-colors',
        'hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
        'disabled:pointer-events-none disabled:opacity-50 data-[active]:bg-accent data-[active]:text-accent-foreground',
        "[&_svg]:size-4 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}
