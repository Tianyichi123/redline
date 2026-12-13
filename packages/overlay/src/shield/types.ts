import type { FreezeViolation } from '@redline/protocol'

export type ShieldBridge = {
  root: ShadowRoot
  dock: HTMLElement
  message: (text: string, warning?: boolean) => void
  restored: (backupId: string) => void
  onState: (picking: boolean, count: number) => void
}

export type ShieldController = {
  readonly picking: boolean
  toggle(): void
  deactivate(): void
  sync(): Promise<void>
  onViolation(snapshotId: string, violations: FreezeViolation[]): void
  paint(): void
  dispose(): void
}

declare global {
  interface Window {
    __redlineShieldFactory?: (bridge: ShieldBridge) => ShieldController
  }
}
