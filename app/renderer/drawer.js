'use strict'

const canvas = document.getElementById('draw-canvas')
const canvasWrap = canvas.parentElement
const ctx = canvas.getContext('2d', { willReadFrequently: true })
const swatchesEl = document.getElementById('swatches')
const colorPicker = document.getElementById('color-picker')
const undoBtn = document.getElementById('btn-undo')
const clearBtn = document.getElementById('btn-clear')
const submitBtn = document.getElementById('btn-submit')
const cancelBtn = document.getElementById('btn-cancel')
const closeBtn = document.getElementById('btn-close')
const hintEl = document.getElementById('status-hint')

const PALETTE = [
  '#6ef9ff',
  '#ff7a00',
  '#ff8ada',
  '#ffe28a',
  '#8affd0',
  '#b7a4ff',
  '#ff5f7e',
  '#ffffff',
]

const MAX_HISTORY = 24
const state = {
  tool: 'brush',
  size: 6,
  color: '#6ef9ff',
  species: 'clown',
  drawing: false,
  lastX: 0,
  lastY: 0,
  history: [],
  defaultHint: '鱼头朝右画，游动时会自动转向',
}

function pushHistory() {
  const snap = ctx.getImageData(0, 0, canvas.width, canvas.height)
  state.history.push(snap)
  if (state.history.length > MAX_HISTORY) state.history.shift()
  updateButtons()
}

function hasAnyInk() {
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 8) return true
  }
  return false
}

function updateButtons() {
  const inked = hasAnyInk()
  canvasWrap.classList.toggle('has-ink', inked)
  undoBtn.disabled = state.history.length === 0
  clearBtn.disabled = !inked
  submitBtn.disabled = !inked
}

function setHint(text, warn = false) {
  hintEl.textContent = text
  hintEl.classList.toggle('is-warn', warn)
}

function buildPalette() {
  swatchesEl.textContent = ''
  for (const hex of PALETTE) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'swatch' + (hex === state.color ? ' is-on' : '')
    btn.style.background = hex
    btn.dataset.color = hex
    btn.title = hex
    swatchesEl.appendChild(btn)
  }
}

function selectColor(hex) {
  state.color = hex
  colorPicker.value = hex
  if (state.tool === 'eraser') setTool('brush')
  for (const el of swatchesEl.querySelectorAll('.swatch')) {
    el.classList.toggle('is-on', el.dataset.color.toLowerCase() === hex.toLowerCase())
  }
}

function setTool(tool) {
  state.tool = tool
  for (const el of document.querySelectorAll('.tool-btn')) {
    el.classList.toggle('is-on', el.dataset.tool === tool)
  }
}

function setSize(size) {
  state.size = size
  for (const el of document.querySelectorAll('.size-btn')) {
    el.classList.toggle('is-on', Number(el.dataset.size) === size)
  }
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / Math.max(1, rect.width)
  const scaleY = canvas.height / Math.max(1, rect.height)
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  }
}

function strokeDot(x, y) {
  ctx.save()
  ctx.globalCompositeOperation = state.tool === 'eraser' ? 'destination-out' : 'source-over'
  ctx.fillStyle = state.color
  ctx.beginPath()
  ctx.arc(x, y, state.size / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function strokeLine(x0, y0, x1, y1) {
  ctx.save()
  ctx.globalCompositeOperation = state.tool === 'eraser' ? 'destination-out' : 'source-over'
  ctx.strokeStyle = state.color
  ctx.lineWidth = state.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
  ctx.restore()
}

function undo() {
  const prev = state.history.pop()
  if (!prev) return
  ctx.putImageData(prev, 0, 0)
  updateButtons()
}

function clearCanvas() {
  if (!hasAnyInk()) return
  pushHistory()
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  updateButtons()
}

/** 裁剪四周空白，压缩到最大 128px 边长，并按鱼缸字符比例计算占位网格尺寸 */
function exportDrawnFish() {
  const w = canvas.width
  const h = canvas.height
  const img = ctx.getImageData(0, 0, w, h)
  const data = img.data

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  const colorHist = new Map()

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      const a = data[idx + 3]
      if (a <= 8) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (a > 80 && (x + y) % 4 === 0) {
        const hex = '#' + [data[idx], data[idx + 1], data[idx + 2]]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')
        colorHist.set(hex, (colorHist.get(hex) || 0) + 1)
      }
    }
  }

  if (maxX < minX || maxY < minY) return null

  const pad = 2
  const sx = Math.max(0, minX - pad)
  const sy = Math.max(0, minY - pad)
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2)
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2)

  const maxSide = 128
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const outW = Math.max(4, Math.round(sw * scale))
  const outH = Math.max(4, Math.round(sh * scale))

  const outCanvas = document.createElement('canvas')
  outCanvas.width = outW
  outCanvas.height = outH
  const outCtx = outCanvas.getContext('2d')
  outCtx.imageSmoothingEnabled = true
  outCtx.imageSmoothingQuality = 'high'
  outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, outW, outH)

  const art = outCanvas.toDataURL('image/png')
  // 按画板占空比映射鱼缸内的物理尺寸，再用格子比例 (13/7) 换算网格宽高，保证不拉伸变形
  const CELL_ASPECT = 13 / 7
  const aspect = sw / sh
  let artH = Math.min(3.5, Math.max(1.4, (sh / h) * 3.5))
  let artW = artH * aspect * CELL_ASPECT
  if (artW > 7.6) {
    const k = 7.6 / artW
    artW *= k
    artH *= k
  }
  if (artW < 1.8) {
    const k = Math.min(1.8 / artW, 3.5 / artH)
    artW *= k
    artH *= k
  }
  artW = Math.min(8, Math.max(1, artW))
  artH = Math.min(4, Math.max(0.5, artH))

  let mainColor = state.color
  let bestCount = 0
  for (const [hex, cnt] of colorHist.entries()) {
    if (cnt > bestCount) {
      bestCount = cnt
      mainColor = hex
    }
  }

  return {
    art,
    artW: Math.round(artW * 100) / 100,
    artH: Math.round(artH * 100) / 100,
    species: state.species,
    color: mainColor,
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  pushHistory()
  const pt = canvasPoint(e)
  state.drawing = true
  state.lastX = pt.x
  state.lastY = pt.y
  strokeDot(pt.x, pt.y)
  updateButtons()
})

canvas.addEventListener('pointermove', (e) => {
  if (!state.drawing) return
  const pt = canvasPoint(e)
  strokeLine(state.lastX, state.lastY, pt.x, pt.y)
  state.lastX = pt.x
  state.lastY = pt.y
})

function finishStroke(e) {
  if (!state.drawing) return
  state.drawing = false
  if (e && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId)
  }
  updateButtons()
}

canvas.addEventListener('pointerup', finishStroke)
canvas.addEventListener('pointercancel', finishStroke)

document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool))
})

document.querySelectorAll('.size-btn').forEach((btn) => {
  btn.addEventListener('click', () => setSize(Number(btn.dataset.size)))
})

swatchesEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.swatch')
  if (!btn) return
  selectColor(btn.dataset.color)
})

colorPicker.addEventListener('input', (e) => {
  selectColor(e.target.value)
})

document.getElementById('species-opts').addEventListener('click', (e) => {
  const btn = e.target.closest('.species-btn')
  if (!btn) return
  state.species = btn.dataset.species
  for (const el of document.querySelectorAll('.species-btn')) {
    el.classList.toggle('is-on', el === btn)
  }
})

undoBtn.addEventListener('click', undo)
clearBtn.addEventListener('click', clearCanvas)
cancelBtn.addEventListener('click', () => window.aq.closeDrawer())
closeBtn.addEventListener('click', () => window.aq.closeDrawer())

submitBtn.addEventListener('click', async () => {
  const fish = exportDrawnFish()
  if (!fish) {
    setHint('画布还是空的，先画几笔再放进鱼缸吧', true)
    return
  }
  submitBtn.disabled = true
  const ok = await window.aq.submitDrawnFish(fish)
  if (!ok) {
    submitBtn.disabled = false
    setHint('图案数据过大，请擦除一点或缩小后再试', true)
  }
})

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.aq.closeDrawer()
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    undo()
  }
})

async function boot() {
  buildPalette()
  updateButtons()
  try {
    const meta = await window.aq.getDrawerMeta()
    if (meta && meta.fishCount >= meta.maxFish) {
      state.defaultHint = `缸内已有 ${meta.maxFish} 条鱼，放进将替换一条已有小鱼`
      setHint(state.defaultHint, true)
    }
  } catch (err) {
    // 忽略元数据获取失败，保持默认提示
  }
}

boot()
