import { MAX_DATA_URL, MAX_PNG_PIXELS, type Rect, type Stroke, type Viewport } from '@redline/protocol'
import { drawStroke, resizeCanvas } from './draw.js'
import { cropRect, inkBounds } from './geometry.js'

type Context = CanvasRenderingContext2D
const excluded = 'redline-studio,script,noscript,style,link,base,meta,iframe,object,embed,audio,template'

function localStyles() {
  let inaccessible = false
  function rules(group: CSSRuleList): string {
    return [...group].map((rule) => {
      if (rule instanceof CSSMediaRule) return matchMedia(rule.conditionText).matches ? rules(rule.cssRules) : ''
      if (rule instanceof CSSImportRule) {
        try { return rule.styleSheet ? rules(rule.styleSheet.cssRules) : '' }
        catch { inaccessible = true; return '' }
      }
      return rule.cssText
    }).join('\n')
  }
  const css = [...document.styleSheets, ...document.adoptedStyleSheets].map((sheet) => {
    if (sheet.disabled || (sheet.media.mediaText && !matchMedia(sheet.media.mediaText).matches)) return ''
    try { return rules(sheet.cssRules) }
    catch { inaccessible = true; return '' }
  }).join('\n').replaceAll(':root', 'html')
  return { css, inaccessible }
}

function bitmap(el: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement): string {
  if (el instanceof HTMLCanvasElement) return el.toDataURL()
  if (el instanceof HTMLImageElement && el.currentSrc.startsWith('data:')) return el.currentSrc
  const canvas = document.createElement('canvas')
  const w = el instanceof HTMLImageElement ? el.naturalWidth : el.videoWidth
  const h = el instanceof HTMLImageElement ? el.naturalHeight : el.videoHeight
  const scale = Math.min(1, 2048 / Math.max(w, h))
  canvas.width = w * scale
  canvas.height = h * scale
  canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL()
}

function serialize(view: Viewport) {
  const { css, inaccessible } = localStyles()
  // Use an inert document so cloning custom elements cannot run host constructors.
  const copy = document.implementation.createHTMLDocument()
  const root = copy.importNode(document.documentElement, true)
  const originals = document.querySelectorAll('*')
  const clones = [root, ...root.querySelectorAll('*')]
  let partial = false
  for (let i = 0; i < originals.length; i++) {
    const el = originals[i]!
    const clone = clones[i]!
    if (el.matches(excluded)) { clone.remove(); continue }
    for (const name of clone.getAttributeNames()) {
      if (/^on|^srcset$|^nonce$|^integrity$/i.test(name)) clone.removeAttribute(name)
    }
    if (el instanceof HTMLElement && clone instanceof HTMLElement) {
      const computed = getComputedStyle(el)
      if (inaccessible) {
        for (const prop of computed) clone.style.setProperty(prop, computed.getPropertyValue(prop))
      }
      if (el instanceof HTMLDialogElement && el.matches(':modal')) {
        const backdrop = copy.createElement('div')
        backdrop.style.cssText = 'position:fixed;inset:0;z-index:2147483645;background:' +
          getComputedStyle(el, '::backdrop').backgroundColor
        clone.before(backdrop)
        clone.style.setProperty('z-index', '2147483646', 'important')
        clone.style.setProperty('display', 'block', 'important')
      }
      if (computed.position === 'fixed' || computed.position === 'sticky') {
        const r = el.getBoundingClientRect()
        if (computed.position === 'sticky') {
          // Sticky elements still occupy flow space while pinned.
          const spacer = clone.cloneNode(false) as HTMLElement
          spacer.style.cssText += ';visibility:hidden!important;position:static!important;box-sizing:border-box!important;' +
            'width:' + r.width + 'px!important;height:' + r.height + 'px!important'
          clone.before(spacer)
        }
        clone.style.cssText += ';position:fixed!important;inset:auto!important;margin:0!important;box-sizing:border-box!important;' +
          'left:' + (r.x + view.scrollX) + 'px!important;top:' + (r.y + view.scrollY) + 'px!important;' +
          'width:' + r.width + 'px!important;height:' + r.height + 'px!important;transform:none!important'
      }
      if (el instanceof HTMLInputElement) {
        if (el.type === 'password' || el.type === 'hidden') clone.removeAttribute('value')
        else clone.setAttribute('value', el.value)
        clone.toggleAttribute('checked', el.checked)
      }
      if (el instanceof HTMLTextAreaElement) clone.textContent = el.value
      if (el instanceof HTMLOptionElement) clone.toggleAttribute('selected', el.selected)
      if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement) {
        const img = copy.createElement('img')
        for (const attr of clone.attributes) img.setAttribute(attr.name, attr.value)
        img.removeAttribute('src')
        img.removeAttribute('loading')
        try { img.src = bitmap(el) } catch { partial = true }
        img.style.width = computed.width
        img.style.height = computed.height
        clone.replaceWith(img)
      }
      if (el !== document.scrollingElement && (el.scrollTop || el.scrollLeft)) {
        for (const child of clone.children) {
          if (child instanceof HTMLElement) child.style.translate = -el.scrollLeft + 'px ' + -el.scrollTop + 'px'
        }
      }
    }
  }
  const style = copy.createElement('style')
  style.textContent = css + '\n*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'
  root.querySelector('head')!.append(style)
  const { width, height, scrollX, scrollY } = view
  root.style.width = document.documentElement.clientWidth + 'px'
  root.style.minHeight = height + scrollY + 'px'
  const markup = new XMLSerializer().serializeToString(root)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + ' ' + height + '"><foreignObject x="' + -scrollX + '" y="' + -scrollY +
    '" width="' + (width + scrollX) + '" height="' + (height + scrollY) + '">' + markup + '</foreignObject></svg>'
  return { svg, partial }
}

function background(ctx: Context, view: Viewport) {
  ctx.fillStyle = matchMedia('(prefers-color-scheme:dark)').matches ? '#16171c' : '#fff'
  ctx.fillRect(0, 0, view.width, view.height)
  ctx.fillStyle = getComputedStyle(document.documentElement).backgroundColor
  ctx.fillRect(0, 0, view.width, view.height)
}

// Restricted CSP or canvas implementations may block SVG foreignObject.
// Preserve actual layout, colors and visible text even on that path.
function paintLayout(ctx: Context, area: Rect) {
  const visible = (r: DOMRect) => r.width && r.height && r.right > area.x && r.bottom > area.y
    && r.x < area.x + area.width && r.y < area.y + area.height
  const range = document.createRange()
  for (const el of document.body.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement) || el.matches(excluded)) continue
    const r = el.getBoundingClientRect()
    if (!visible(r)) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.opacity === '0') continue
    ctx.fillStyle = style.backgroundColor
    ctx.beginPath()
    ctx.roundRect(r.x, r.y, r.width, r.height, parseFloat(style.borderRadius) || 0)
    ctx.fill()
    if (parseFloat(style.borderTopWidth)) {
      ctx.strokeStyle = style.borderTopColor
      ctx.lineWidth = parseFloat(style.borderTopWidth)
      ctx.stroke()
    }
    ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
    ctx.fillStyle = style.color
    ctx.textBaseline = 'middle'
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
      range.selectNodeContents(node)
      const box = range.getBoundingClientRect()
      if (visible(box)) ctx.fillText(node.textContent.trim(), box.x, box.y + box.height / 2, box.width)
    }
  }
}

function viewport(): Viewport {
  return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scrollX, scrollY }
}

// Preserve physical DPR in the record. Scale only the exported raster when
// a large screen or high-entropy background would exceed the transport limit.
export function exportScale(crop: Rect, dpr: number) {
  let scale = Math.min(dpr, 16384 / Math.max(crop.width, crop.height),
    Math.sqrt(MAX_PNG_PIXELS / (crop.width * crop.height)))
  while (Math.round(crop.width * scale) * Math.round(crop.height * scale) > MAX_PNG_PIXELS) scale *= .999
  return scale
}

export async function capture(strokes: Stroke[]) {
  const view = viewport()
  const crop = strokes.length ? cropRect(inkBounds(strokes), view)
    : { x: 0, y: 0, width: view.width, height: view.height }
  const canvas = document.createElement('canvas')
  let imageScale = exportScale(crop, view.dpr)
  let capture: 'dom' | 'fallback' = 'dom'
  let image: HTMLImageElement | undefined
  try {
    const { svg, partial } = serialize(view)
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await img.decode()
    image = img
    if (partial) capture = 'fallback'
  } catch { capture = 'fallback' }

  function init() {
    const ctx = resizeCanvas(canvas, crop.width, crop.height, imageScale)
    ctx.translate(-crop.x, -crop.y)
    background(ctx, view)
    return ctx
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    let ctx = init()
    if (image) {
      try {
        ctx.drawImage(image, 0, 0, view.width, view.height)
        ctx.getImageData(0, 0, 1, 1)
      } catch {
        image = undefined
        capture = 'fallback'
        ctx = init()
      }
    }
    if (!image) paintLayout(ctx, crop)
    for (const stroke of strokes) drawStroke(ctx, stroke)
    const png = canvas.toDataURL('image/png')
    if (png.startsWith('data:image/png;') && png.length <= MAX_DATA_URL) {
      return { viewport: view, crop, capture, imageScale, png }
    }
    imageScale *= .7
  }
  throw new Error('PNG exceeds the local image budget')
}
