import { isAbsolute, join, relative, resolve } from 'node:path'
import { access, readdir, readFile } from 'node:fs/promises'
import type { DomFingerprint, StyleSystem } from '@redline/protocol'

const TAILWIND_CONFIGS = [
  'tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts',
]

const TAILWIND_CLASS_RE = /^(?:(?:hover|focus|active|dark|sm|md|lg|xl|2xl):)*(?:flex|inline-flex|grid|block|inline-block|hidden|relative|absolute|fixed|sticky|items-\w+|justify-\w+|content-\w+|self-\w+|gap-(?:\[[^\]]+\]|\w+(?:\.\d+)?)|[mp][xytrbl]?-(?:\[[^\]]+\]|\w+(?:\.\d+)?)|rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?|text-(?:xs|sm|base|lg|xl|[2-9]xl|white|black|transparent|[a-z]+-\d{2,3}|\[[^\]]+\])|bg-(?:white|black|transparent|[a-z]+-\d{2,3}|\[[^\]]+\])|leading-(?:\w+|\[[^\]]+\])|opacity-(?:\d+|\[[^\]]+\])|font-(?:thin|light|normal|medium|semibold|bold|extrabold|mono|sans|serif)|w-(?:\d+|full|auto|screen|\[[^\]]+\])|h-(?:\d+|full|auto|screen|\[[^\]]+\])|border(?:-[\w-]+)?|shadow(?:-[\w-]+)?)$/

const CSS_MODULE_CLASS_RE = /^[A-Za-z][A-Za-z0-9-]*_[A-Za-z0-9-]+__[A-Za-z0-9_-]{5,}$/
const CSS_MODULE_IMPORT_RE = /\bfrom\s+['"][^'"]+\.module\.(?:css|scss|sass|less)['"]/
const PLAIN_CSS_IMPORT_RE = /\bimport\s+(?:[^'"]+\s+from\s+)?['"][^'"]+(?<!\.module)\.(?:css|scss|sass|less)['"]/
const INLINE_STYLE_RE = /\bstyle\s*=\s*(?:\{\{|["'])/

async function exists(path: string): Promise<boolean> {
  try { await access(path); return true } catch { return false }
}

async function readWorkspaceFile(root: string, file: string): Promise<string | null> {
  const base = resolve(root)
  const abs = isAbsolute(file) ? resolve(file) : resolve(base, file)
  const rel = relative(base, abs)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  try { return await readFile(abs, 'utf8') } catch { return null }
}

function countTailwindClasses(classes: readonly string[]): number {
  let count = 0
  for (const token of classes) {
    if (TAILWIND_CLASS_RE.test(token)) count++
  }
  return count
}

async function hasTailwindWorkspace(root: string): Promise<boolean> {
  for (const config of TAILWIND_CONFIGS) {
    if (await exists(join(root, config))) return true
  }
  const pkgRaw = await readWorkspaceFile(root, 'package.json')
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as {
        dependencies?: Record<string, unknown>
        devDependencies?: Record<string, unknown>
      }
      const deps = { ...pkg.dependencies, ...pkg.devDependencies }
      if ('tailwindcss' in deps || '@tailwindcss/vite' in deps || '@tailwindcss/postcss' in deps) {
        return true
      }
    } catch { /* Ignore malformed package.json */ }
  }
  for (const candidate of ['src/index.css', 'src/app.css', 'src/globals.css', 'app/globals.css', 'styles/globals.css']) {
    const css = await readWorkspaceFile(root, candidate)
    if (css && (/@import\s+['"]tailwindcss['"]/.test(css) || /@tailwind\s+utilities\b/.test(css))) {
      return true
    }
  }
  return false
}

async function hasWorkspacePlainCss(root: string): Promise<boolean> {
  for (const dir of [root, join(root, 'src'), join(root, 'styles')]) {
    try {
      const entries = await readdir(dir)
      if (entries.some((name) => /\.(?:css|scss|sass|less)$/.test(name) && !/\.module\./.test(name))) {
        return true
      }
    } catch { /* Directory absent */ }
  }
  return false
}

/** Sniff the style system governing a target element from its source file, classes, and workspace. */
export async function detectStyleSystem(
  root: string,
  target?: DomFingerprint,
  sourceFile?: string,
  lineNumber?: number,
): Promise<StyleSystem> {
  const classes = target?.classList ?? []
  const twClassCount = countTailwindClasses(classes)
  const hasModuleClass = classes.some((cls) => CSS_MODULE_CLASS_RE.test(cls))

  let hasModuleImport = false
  let hasPlainCssImport = false
  let lineHasInlineStyle = false
  let fileHasInlineStyle = false
  let sourceTailwindCount = 0

  if (sourceFile) {
    const text = await readWorkspaceFile(root, sourceFile)
    if (text) {
      hasModuleImport = CSS_MODULE_IMPORT_RE.test(text)
      hasPlainCssImport = PLAIN_CSS_IMPORT_RE.test(text)
      fileHasInlineStyle = INLINE_STYLE_RE.test(text)
      if (lineNumber && lineNumber > 0) {
        const lines = text.split('\n')
        const start = Math.max(0, lineNumber - 3)
        const end = Math.min(lines.length, lineNumber + 3)
        const snippet = lines.slice(start, end).join('\n')
        lineHasInlineStyle = INLINE_STYLE_RE.test(snippet)
        const classMatch = snippet.match(/class(?:Name)?\s*=\s*["']([^"']+)["']/)
        if (classMatch) sourceTailwindCount = countTailwindClasses(classMatch[1]!.split(/\s+/).filter(Boolean))
      } else {
        for (const match of text.matchAll(/class(?:Name)?\s*=\s*["']([^"']+)["']/g)) {
          sourceTailwindCount = Math.max(sourceTailwindCount, countTailwindClasses(match[1]!.split(/\s+/).filter(Boolean)))
        }
      }
    }
  }

  if (lineHasInlineStyle && !hasModuleImport && twClassCount < 2 && sourceTailwindCount < 2 && classes.length === 0) {
    return 'inline_style'
  }
  if (hasModuleImport || hasModuleClass) return 'css_modules'
  if (twClassCount >= 2 || sourceTailwindCount >= 2 || await hasTailwindWorkspace(root)) return 'tailwind'
  if (hasPlainCssImport) return 'plain_css'
  if (lineHasInlineStyle || (fileHasInlineStyle && classes.length === 0)) return 'inline_style'
  if (classes.length > 0 && await hasWorkspacePlainCss(root)) return 'plain_css'
  return 'unknown'
}
