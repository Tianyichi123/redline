import { describe, expect, it } from 'vitest'
import { runtimeLocation } from '../src/locator.js'

function host(properties: Record<string, unknown>, attrs: Record<string, string> = {}) {
  return { ...properties, getAttribute: (key: string) => attrs[key] ?? null } as unknown as Element
}

describe('runtime source metadata', () => {
  it.each(['__reactFiber$test', '__reactInternalInstance$test'])('walks %s and keeps the closest source and owner', (key) => {
    const parent = { type: { displayName: 'PricingCard' }, _debugSource: { fileName: 'Outer.tsx', lineNumber: 12 } }
    const info = runtimeLocation(host({ [key]: {
      type: 'button', return: parent,
      _debugSource: { fileName: 'PricingCard.tsx', lineNumber: 68, columnNumber: 9 },
    } }))
    expect(info.source).toEqual({ fileName: 'PricingCard.tsx', lineNumber: 68, columnNumber: 9,
      componentName: 'PricingCard', source_confidence: 'exact_fiber' })
    expect(runtimeLocation(host({ [key]: { return: parent } })).source?.lineNumber).toBe(12)
  })
  it('terminates cyclic chains without assigning fabricated source lines', () => {
    const fiber: Record<string, unknown> = { type: { name: 'Owner' } }
    fiber.return = fiber
    expect(runtimeLocation(host({ __reactFiber$test: fiber }))).toEqual({ componentName: 'Owner', source: undefined })
  })
  it('supports Vue file metadata without inventing a line', () => {
    expect(runtimeLocation(host({ __vueParentComponent: { type: { __file: 'Panel.vue', name: 'Panel' } } })).source)
      .toEqual({ fileName: 'Panel.vue', componentName: 'Panel', source_confidence: 'exact_vue' })
  })
  it.each(['data-source-loc', 'data-redline-loc'])('supports %s including paths with drive letters', (key) => {
    expect(runtimeLocation(host({}, { [key]: 'C:/project/App.tsx:49:7' })).source)
      .toEqual({ fileName: 'C:/project/App.tsx', lineNumber: 49, columnNumber: 7, source_confidence: 'exact_attr' })
  })
})
