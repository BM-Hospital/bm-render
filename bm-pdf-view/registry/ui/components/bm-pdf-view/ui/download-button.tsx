import { Download } from 'lucide-react';

import { ToolbarButton, type ToolbarButtonProps } from '@/components/bm-pdf-view/ui/toolbar';
import { usePdfDocumentActions } from '@/hooks/bm-pdf-view/use-pdf-document-actions';

/** Save the document, with the changes made in the viewer. */
export function PdfDownloadButton({ fileName, ...props }: ToolbarButtonProps & { fileName?: string }) {
  const actions = usePdfDocumentActions();
  return (
    <ToolbarButton
      aria-label="Download"
      disabled={!actions.canDownload || actions.busy !== null}
      onClick={() => void actions.download(fileName)}
      {...props}
    >
      {props.children ?? <Download />}
    </ToolbarButton>
  );
}
