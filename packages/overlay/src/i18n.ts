const key = 'redline:lang'

export function isZh() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    if (saved === 'zh' || saved === 'en') return saved === 'zh'
  } catch { /* Storage disabled. */ }
  return typeof navigator === 'undefined' || /^zh\b/i.test(navigator.language || 'zh')
}

export function toggleLang() {
  const next = isZh() ? 'en' : 'zh'
  try { localStorage.setItem(key, next) } catch { /* Storage disabled. */ }
  return next
}

export const tr = (cn: string, en: string) => (isZh() ? cn : en)
