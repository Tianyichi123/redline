import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { locateTargets } from '../src/locator/index.js'
import { bestInFile } from '../src/locator/score.js'
import { button, project } from './annotation-fixtures.js'

describe('Tier 3 source location', () => {
  it('scores matching text above class alone, rewards both and rejects unrelated tags', () => {
    const score = (markup: string) => bestInFile(markup, 'src/App.vue', [button()])[0]?.score ?? 0
    const classes = score('<button class="go special">返回</button>')
    const text = score('<button class="other">开始体验</button>')
    expect(score('<button class="go special">开始体验</button>')).toBeGreaterThan(text)
    expect(text).toBeGreaterThan(classes)
    expect(classes).toBeGreaterThan(0)
    expect(score('<button class="gopher">go</button>')).toBe(0)
    expect(score('<div class="go special">开始体验</div>')).toBe(0)
    expect(score('<button />')).toBe(0)
  })

  it.each(['rg', 'redline-missing-rg'])('matches the opening JSX line with %s and ignores generated trees', async (rg) => {
    const dir = await project()
    for (const excluded of ['node_modules', '.git', 'dist', '.redline']) {
      const child = join(dir, 'A', excluded, 'other')
      await mkdir(child, { recursive: true })
      await writeFile(join(child, 'First.tsx'), '<div className="controls"><button className="go special">开始体验</button></div>')
    }
    await symlink(join(dir, 'A', 'dist'), join(dir, 'A', 'linked'))
    await writeFile(join(dir, 'A', 'decoy.html'), '<button class="go">返回</button>')
    const [target, missing] = await locateTargets(dir, [button(), { ...button(), tag: 'nav' }], rg)
    expect(target?.source).toMatchObject({
      fileName: 'Panel.tsx', lineNumber: 3, columnNumber: 5, source_confidence: 'heuristic_search',
    })
    expect(missing?.source).toBeUndefined()
  })
  it('accepts bound Vue classes and finds multiple elements in a single scan', async () => {
    const dir = await project()
    await writeFile(join(dir, 'Example.vue'), '<template>\n  <p :class="active ? \'lead\' : \'normal\'">{{copy}}</p>\n</template>')
    const hits = await locateTargets(dir, [button(), { ...button(), tag: 'p', classList: ['lead'] }])
    expect(hits[0]?.source?.fileName).toBe('Panel.tsx')
    expect(hits[1]?.source).toMatchObject({ fileName: 'Example.vue', lineNumber: 2 })
  })
  it.each(['rg', 'redline-missing-rg'])('ignores commented tags and combines static and dynamic classes with %s', async (rg) => {
    const dir = await project()
    const source = [
      '<!-- <p class="label lead">预约</p> -->',
      '// <p class="label lead">预约</p>',
      '/* <p class="label lead">预约</p> */',
      '<p class="label">预约</p>',
      '  <p class="label" :class="{lead: active}">预约</p>',
    ].join('\n')
    await writeFile(join(dir, 'Title.vue'), source)
    const [result] = await locateTargets(dir, [{
      ...button(), tag: 'p', classList: ['label', 'lead'], text: '预约',
      source: { fileName: 'Parent.vue', lineNumber: 90, source_confidence: 'exact_fiber', viaAncestor: true },
    }], rg)
    expect(result?.source).toMatchObject({ fileName: 'Title.vue', lineNumber: 5, columnNumber: 3 })
  })
  it('never overwrites an exact source with a heuristic candidate', async () => {
    const known = { ...button(), source: { fileName: 'Real.tsx', source_confidence: 'exact_attr' as const } }
    const result = await locateTargets(await project(), [known, button()])
    expect(result[0]).toEqual(known)
    expect(result[1]?.source?.fileName).toBe('Panel.tsx')
  })
})
