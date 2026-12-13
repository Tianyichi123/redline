import type { DomFingerprint, SourceLocation } from '@redline/protocol'

const compact = (value: string) => value.replace(/\s+/gu, '').toLowerCase()
const tokenPattern = /[^\s"'=`{}<>(),;]+/gu
const tokenSet = (value: string) => new Set(value.match(tokenPattern) ?? [])

export interface Candidate {
  tag: string
  classes: Set<string>
  text: string
  nearby: Set<string>
  line: number
  column: number
}

export function scoreCandidate(target: DomFingerprint, candidate: Candidate) {
  if (candidate.tag !== target.tag.toLowerCase()) return 0
  const text = compact(target.text)
  const sameText = text && candidate.text.includes(text)
  const common = target.classList.filter((name) => candidate.classes.has(name)).length
  const parent = target.parents[0]?.classList.some((name) => candidate.nearby.has(name))
  const component = target.componentName && candidate.nearby.has(target.componentName)
  // A tag alone (especially div/span) is not enough to claim a source line.
  if (!sameText && !common && !parent && !component) return 0
  return 3 + (sameText ? 10 : 0) + (common ? 4 + 4 * common / target.classList.length : 0)
    + (parent ? 2 : 0) + (component ? 1 : 0)
}

// Keep quoted strings, JSX expressions and arrow functions inside an opening tag.
function openingEnd(source: string, start: number) {
  let quote = '', braces = 0
  for (let i = start; i < Math.min(source.length, start + 4096); i++) {
    const char = source[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
    } else if ('"`\''.includes(char)) quote = char
    else if (char === '{') braces++
    else if (char === '}') braces = Math.max(0, braces - 1)
    else if (!braces && char === '>') return i
    else if (!braces && char === '<') break
  }
  return -1
}

export function* candidates(source: string, tags: Set<string>): Generator<Candidate> {
  // Mask (rather than remove) comments so line/column offsets stay stable.
  source = source.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|^[\t ]*\/\/[^\n]*/gm,
    (comment) => comment.replace(/[^\r\n]/g, ' '))
  let line = 1, cursor = 0, lastBreak = -1
  for (const match of source.matchAll(/<([a-zA-Z][\w.:-]*)(?=[\s/>])/g)) {
    const tag = match[1]!.toLowerCase()
    if (!tags.has(tag)) continue
    const start = match.index
    const end = openingEnd(source, start + match[0].length)
    if (end < 0) continue
    for (; cursor < start; cursor++) {
      if (source[cursor] === '\n') { line++; lastBreak = cursor }
    }
    const opening = source.slice(start, end)
    const classAttrs = opening.matchAll(/\s(?::|v-bind:)?(?:class|className)\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\}|[^\s>]+)/gi)
    const classes = Array.from(classAttrs, (m) => m[1]).join(' ')
    const body = opening.endsWith('/') || /^(img|input|br|hr|source)$/.test(tag)
      ? '' : source.slice(end + 1, end + 513).split('</' + match[1] + '>')[0]!
    yield {
      tag, classes: tokenSet(classes.replace(/([{,]\s*)([\w-]+)\s*:/g, '$1$2 ')),
      text: compact(body.replace(/<[^>]*>|\{[^}]*\}/g, ' ').replaceAll('&amp;', '&').replaceAll('&nbsp;', ' ')),
      nearby: tokenSet(source.slice(Math.max(0, start - 1000), start)),
      line, column: start - lastBreak,
    }
  }
}

export interface Match { score: number, source: SourceLocation }
export function bestInFile(
  content: string, fileName: string, targets: DomFingerprint[],
): Array<Match | undefined> {
  const best: Array<Match | undefined> = new Array(targets.length)
  const tags = new Set(targets.map((t) => t.tag.toLowerCase()))
  for (const candidate of candidates(content, tags)) {
    targets.forEach((target, i) => {
      const score = scoreCandidate(target, candidate)
      if (score <= (best[i]?.score ?? 0)) return
      best[i] = {
        score,
        source: {
          fileName, lineNumber: candidate.line, columnNumber: candidate.column,
          source_confidence: 'heuristic_search', componentName: target.componentName,
        },
      }
    })
  }
  return best
}
