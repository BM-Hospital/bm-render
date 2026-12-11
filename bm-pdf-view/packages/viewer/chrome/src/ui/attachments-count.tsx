/**
 * How many files the document carries, the `attachments-count` item of the attachments panel's
 * bar: its attachments and the files on its pages.
 */
import { useAttachmentState } from '@bm-pdf-view/react/attachment';
import { useT } from '@bm-pdf-view/react/i18n';

export function AttachmentsCount() {
  const t = useT();
  const { files } = useAttachmentState();
  return (
    <span className="text-fg-muted whitespace-nowrap text-xs">
      {t('attachments.count', { params: { count: files.length } })}
    </span>
  );
}
