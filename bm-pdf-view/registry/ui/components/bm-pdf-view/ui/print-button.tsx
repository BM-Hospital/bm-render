import { Printer } from 'lucide-react';

import { ToolbarButton, type ToolbarButtonProps } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfDocumentActions } from '@/hooks/bm-pdf-view/use-pdf-document-actions';

/** Print the document with the browser's dialog. */
export function PdfPrintButton(props: ToolbarButtonProps) {
  const actions = usePdfDocumentActions();
  return (
    <ToolbarButton aria-label="Print" disabled={actions.busy !== null} onClick={() => void actions.print()} {...props}>
      {props.children ?? <Printer />}
    </ToolbarButton>
  );
}
