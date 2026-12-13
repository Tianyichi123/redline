import { realpath, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { Studio, stdioActions } from '@redline/core'
import {
  AcknowledgeInputSchema, CaptureInputSchema, ListFreezeZonesInputSchema, ListSnapshotsInputSchema,
  OpenPreviewInputSchema, OpenPreviewOutputSchema, PendingInputSchema, RestoreFreezeZoneInputSchema,
  RollbackInputSchema,
} from '@redline/protocol'
import { checkProject, pluginPreview } from './preview.js'

export { captureVisualSnapshot } from '@redline/core'

// Native DSH sessions can change cwd independently of the desktop process.
// Use the same contracts, per-project proxy lookup and write locks as stdio.
export async function workspace(path: string) {
  if (!isAbsolute(path)) throw new Error('请选择本机项目目录')
  const root = await realpath(path)
  if (!(await stat(root)).isDirectory()) throw new Error('请选择项目目录')
  await checkProject(root, new URL('./', import.meta.url))
  const studio = new Studio(root)
  const actions = stdioActions(studio)
  const preview = pluginPreview(root, new URL('./overlay.js', import.meta.url))
  return {
    async invoke(tool: string, input: unknown) {
      switch (tool) {
        case 'open_redline':
          return OpenPreviewOutputSchema.parse(await preview.launch(OpenPreviewInputSchema.parse(input)))
        case 'get_pending_annotations': {
          PendingInputSchema.parse(input)
          const { annotations, active_freeze_zones } = await studio.pending()
          // Keep the crop path. Avoid placing whole base64 screenshots in DSH's chat history.
          return {
            annotations: annotations.map(({ annotated_crop_image_base64: _png, ...item }) => item),
            ...(active_freeze_zones ? { active_freeze_zones } : {}),
          }
        }
        case 'list_visual_snapshots': return studio.list(ListSnapshotsInputSchema.parse(input))
        case 'capture_visual_snapshot': return actions.capture(CaptureInputSchema.parse(input))
        case 'acknowledge_annotation': return actions.acknowledge(AcknowledgeInputSchema.parse(input))
        case 'rollback_visual_snapshot': return actions.rollback(RollbackInputSchema.parse(input))
        case 'list_freeze_zones':
          ListFreezeZonesInputSchema.parse(input)
          return studio.listFreezeZones()
        case 'restore_freeze_zone_files':
          return actions.restoreFreezeZoneFiles(RestoreFreezeZoneInputSchema.parse(input))
        default: throw new Error('Unknown Redline tool')
      }
    },
    async close() { await Promise.all([preview.close(), studio.close()]) },
  }
}
