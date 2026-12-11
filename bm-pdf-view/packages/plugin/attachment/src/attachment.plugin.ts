import { definePlugin } from '@bm-pdf-view/core';
import { AnnotationToken } from '@bm-pdf-view/plugin-annotation/contract';
import { StageToken } from '@bm-pdf-view/plugin-stage/contract';

import { AttachmentToken } from './contract';
import { createAttachmentController } from './controller';
import { initialAttachmentModel } from './model';

/**
 * The files a document carries. Document-scoped; optionally uses the
 * annotations (a page's files, and removing and saving them) and the stage
 * (going to a page's file).
 */
export const attachmentPlugin = () =>
  definePlugin({
    id: 'attachment',
    token: AttachmentToken,
    scope: 'document',
    optional: [AnnotationToken, StageToken],
    state: initialAttachmentModel,
    create: createAttachmentController,
  });
