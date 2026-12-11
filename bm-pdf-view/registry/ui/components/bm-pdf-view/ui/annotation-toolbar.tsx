import { Highlighter, MousePointer2, PenLine, Square, StickyNote, Strikethrough, Type, Underline } from 'lucide-react';
import type { ComponentType } from 'react';

import { useInteraction, useInteractionState } from '@/components/bm-pdf-view/react/interaction';
import { ToolbarButton, ToolbarGroup } from '@/components/bm-pdf-view/ui/toolbar';

export interface AnnotationTool {
  /** The tool id: `highlight`, `underline`, `strikeout`, `ink`, `square`, `circle`, `note`, `free-text`, ... */
  id: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

export const DEFAULT_ANNOTATION_TOOLS: AnnotationTool[] = [
  { id: 'highlight', label: 'Highlight', icon: Highlighter },
  { id: 'underline', label: 'Underline', icon: Underline },
  { id: 'strikeout', label: 'Strike out', icon: Strikethrough },
  { id: 'ink', label: 'Draw', icon: PenLine },
  { id: 'square', label: 'Rectangle', icon: Square },
  { id: 'free-text', label: 'Text box', icon: Type },
  { id: 'note', label: 'Note', icon: StickyNote },
];

/**
 * Pick an annotation tool (a second click puts the pointer back). Needs `interactionPlugin()` and
 * `annotationPlugin()`, and `<AnnotationLayer />` (from `pdf-annotation`) in the pages' layers.
 */
export function PdfAnnotationToolbar({
  tools = DEFAULT_ANNOTATION_TOOLS,
  className,
}: {
  tools?: AnnotationTool[];
  className?: string;
}) {
  const interaction = useInteraction();
  const { activeToolId, available } = useInteractionState((state) => ({
    activeToolId: state.activeToolId,
    available: state.tools.map((tool) => tool.id).join(' '),
  }));
  const has = new Set(available.split(' '));
  return (
    <ToolbarGroup className={className}>
      <ToolbarButton
        aria-label="Select"
        active={activeToolId === interaction.getDefaultToolId()}
        onClick={() => interaction.activateDefaultTool()}
      >
        <MousePointer2 />
      </ToolbarButton>
      {tools
        .filter((tool) => has.has(tool.id))
        .map(({ id, label, icon: Icon }) => (
          <ToolbarButton
            key={id}
            aria-label={label}
            title={label}
            active={activeToolId === id}
            onClick={() => (activeToolId === id ? interaction.activateDefaultTool() : interaction.activateTool(id))}
          >
            {Icon ? <Icon /> : label}
          </ToolbarButton>
        ))}
    </ToolbarGroup>
  );
}
