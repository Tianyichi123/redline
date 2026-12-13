import type { AnnotationRecord, Stroke } from '@redline/protocol'
import type { capture } from '../capture.js'

export type CaptureFn = typeof capture

export type ScrubberBridge = {
  root: ShadowRoot
  dock: HTMLElement
  capture: CaptureFn
  message: (text: string, warning?: boolean) => void
  submitted: (record: AnnotationRecord) => void
  onState: (picking: boolean, open: boolean) => void
}

export type ScrubberController = {
  readonly picking: boolean
  readonly open: boolean
  toggle(): void
  openFor(element: Element): void
  deactivate(): void
  onAcknowledged(annotationId: string): void
  paint(): void
  dispose(): void
}

declare global {
  interface Window {
    __redlineScrubberFactory?: (bridge: ScrubberBridge) => ScrubberController
  }
}
