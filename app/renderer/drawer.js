'use strict'

const canvas = document.getElementById('draw-canvas')
const canvasWrap = canvas.parentElement
const ctx = canvas.getContext('2d', { willReadFrequently: true })
const swatchesEl = document.getElementById('swatches')
const colorPicker = document.getElementById('color-picker')
const undoBtn = document.getElementById('btn-undo')
const clearBtn = document.getElementById('btn-clear')
const saveTplBtn = document.getElementById('btn-save-tpl')
const updateTplBtn = document.getElementById('btn-update')
const submitBtn = document.getElementById('btn-submit')
const cancelBtn = document.getElementById('btn-cancel')
const closeBtn = document.getElementById('btn-close')
const hintEl = document.getElementById('status-hint')
const libraryStrip = document.getElementById('library-strip')
const libraryCountEl = document.getElementById('library-count')
const hueSlider = document.getElementById('hue-slider')
const hueValEl = document.getElementById('hue-val')
const tintPicker = document.getElementById('tint-picker')
const tintBtn = document.getElementById('btn-tint')
const resetToneBtn = document.getElementById('btn-reset-tone')
const autoSaveWrap = document.getElementById('auto-save-wrap')
const autoSaveChk = document.getElementById('chk-auto-save')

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

const SPECIES_LABEL = {
  clown: '粘人',
  calm: '悠闲',
  shy: '胆小',
  guard: '护卫',
}

const MAX_HISTORY = 24
const MAX_TEMPLATES = 24

const state = {
  tool: 'brush',
  size: 6,
  color: '#6ef9ff',
  species: 'clown',
  drawing: false,
  lastX: 0,
  lastY: 0,
  history: [],
  templates: [],
  editingId: null,
  // 调色基准快照：无损色相偏移/整体换色的源像素；每次主动手绘修改后清空重新采样
  toneBase: null,
  hueDeg: 0,
  tintHex: null,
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

function clearToneState() {
  state.toneBase = null
  state.hueDeg = 0
  state.tintHex = null
  hueSlider.value = '0'
  hueValEl.textContent = '0°'
  resetToneBtn.disabled = true
}

function updateModeUi() {
  const isEditing = Boolean(state.editingId)
  updateTplBtn.hidden = !isEditing
  saveTplBtn.textContent = isEditing ? '另存新鱼' : '存到鱼库'
  autoSaveWrap.hidden = isEditing
}

function updateButtons() {
  const inked = hasAnyInk()
  canvasWrap.classList.toggle('has-ink', inked)
  undoBtn.disabled = state.history.length === 0
  clearBtn.disabled = !inked
  saveTplBtn.disabled = !inked
  updateTplBtn.disabled = !inked || !state.editingId
  submitBtn.disabled = !inked
  hueSlider.disabled = !inked
  tintBtn.disabled = !inked
  updateModeUi()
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

function setSpecies(species) {
  state.species = SPECIES_LABEL[species] ? species : 'clown'
  for (const el of document.querySelectorAll('.species-btn')) {
    el.classList.toggle('is-on', el.dataset.species === state.species)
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
  clearToneState()
  updateButtons()
}

function clearCanvas() {
  if (!hasAnyInk()) return
  pushHistory()
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  clearToneState()
  updateButtons()
}

// ---------------------------------------------------------------- 像素无损调色

function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ]
}

function parseHexRgb(hex) {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function ensureToneBase() {
  if (!state.toneBase) {
    pushHistory()
    state.toneBase = ctx.getImageData(0, 0, canvas.width, canvas.height)
  }
}

function applyTonePreview() {
  if (!state.toneBase) return
  const src = state.toneBase.data
  const out = new ImageData(new Uint8ClampedArray(src), state.toneBase.width, state.toneBase.height)
  const dst = out.data

  const hueShift = ((state.hueDeg % 360) + 360) % 360 / 360
  const hasTint = Boolean(state.tintHex)
  const tintRgb = hasTint ? parseHexRgb(state.tintHex) : null
  const tintHsl = hasTint ? rgbToHsl(tintRgb[0], tintRgb[1], tintRgb[2]) : null

  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3]
    if (a <= 4) continue
    const r = src[i]
    const g = src[i + 1]
    const b = src[i + 2]
    const [h, s, l] = rgbToHsl(r, g, b)

    if (hasTint) {
      // 极暗的黑色眼睛/描边保持深邃，其余按原明度迁移到目标色相与饱和度
      if (l < 0.14) continue
      const targetS = Math.max(0.25, tintHsl[1])
      const targetL = Math.min(0.92, Math.max(0.18, l * 0.72 + tintHsl[2] * 0.28))
      const [nr, ng, nb] = hslToRgb((tintHsl[0] + hueShift) % 1, targetS, targetL)
      dst[i] = nr
      dst[i + 1] = ng
      dst[i + 2] = nb
      continue
    }

    if (state.hueDeg !== 0 && s > 0.08) {
      const [nr, ng, nb] = hslToRgb((h + hueShift) % 1, s, l)
      dst[i] = nr
      dst[i + 1] = ng
      dst[i + 2] = nb
    }
  }

  ctx.putImageData(out, 0, 0)
  resetToneBtn.disabled = state.hueDeg === 0 && !state.tintHex
}

function resetTone() {
  if (!state.toneBase) return
  ctx.putImageData(state.toneBase, 0, 0)
  clearToneState()
  updateButtons()
}

// ---------------------------------------------------------------- 导出 & 鱼库加载

/** 裁剪四周空白，压缩到指定最大边长，并按鱼缸字符比例计算占位网格尺寸 */
function exportDrawnFish(maxSide = 128) {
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

function loadTemplateToCanvas(tpl) {
  if (!tpl || !tpl.art) return
  const img = new Image()
  img.onload = () => {
    if (hasAnyInk()) pushHistory()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const maxW = canvas.width - 28
    const maxH = canvas.height - 22
    const scale = Math.min(maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight), 1.6)
    const dw = Math.round(img.naturalWidth * scale)
    const dh = Math.round(img.naturalHeight * scale)
    const dx = Math.round((canvas.width - dw) / 2)
    const dy = Math.round((canvas.height - dh) / 2)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, dx, dy, dw, dh)

    state.editingId = tpl.id
    setSpecies(tpl.species)
    if (tpl.color) tintPicker.value = tpl.color
    clearToneState()
    renderLibrary()
    updateButtons()
    setHint('已加载鱼库作品，可调色或继续画笔修改')
  }
  img.src = tpl.art
}

function startNewDrawing() {
  if (hasAnyInk()) pushHistory()
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  state.editingId = null
  clearToneState()
  renderLibrary()
  updateButtons()
  setHint(state.defaultHint)
}

function renderLibrary() {
  libraryStrip.textContent = ''
  libraryCountEl.textContent = `${state.templates.length} / ${MAX_TEMPLATES}（单击编辑/调色 · 双击直接放入）`

  const newCard = document.createElement('button')
  newCard.type = 'button'
  newCard.className = 'tpl-card is-new' + (!state.editingId ? ' is-on' : '')
  newCard.title = '新建空白画布'
  const plus = document.createElement('span')
  plus.className = 'tpl-new-plus'
  plus.textContent = '+'
  const newTxt = document.createElement('span')
  newTxt.className = 'tpl-new-text'
  newTxt.textContent = '新画一条'
  newCard.append(plus, newTxt)
  newCard.addEventListener('click', startNewDrawing)
  libraryStrip.appendChild(newCard)

  if (!state.templates.length) {
    const empty = document.createElement('span')
    empty.className = 'library-empty'
    empty.textContent = '画好后点「存到鱼库」即可保存，下次直接放或改色'
    libraryStrip.appendChild(empty)
    return
  }

  for (const tpl of state.templates) {
    const card = document.createElement('div')
    card.className = 'tpl-card' + (state.editingId === tpl.id ? ' is-on' : '')
    card.title = '单击加载编辑/调色 · 双击直接放进鱼缸'

    const img = document.createElement('img')
    img.className = 'tpl-thumb'
    img.src = tpl.art
    img.alt = '已保存的手绘鱼'

    const tag = document.createElement('span')
    tag.className = 'tpl-tag'
    tag.textContent = SPECIES_LABEL[tpl.species] || '悠闲'

    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'tpl-del'
    del.textContent = '×'
    del.title = '从鱼库删除'
    del.addEventListener('click', async (e) => {
      e.stopPropagation()
      const next = await window.aq.deleteDrawnTemplate(tpl.id)
      state.templates = Array.isArray(next) ? next : []
      if (state.editingId === tpl.id) state.editingId = null
      renderLibrary()
      updateButtons()
      setHint('已从鱼库移除')
    })

    card.append(img, tag, del)
    card.addEventListener('click', () => loadTemplateToCanvas(tpl))
    card.addEventListener('dblclick', async () => {
      await window.aq.submitDrawnFish({
        art: tpl.art,
        artW: tpl.artW,
        artH: tpl.artH,
        species: tpl.species,
        color: tpl.color,
      })
    })
    libraryStrip.appendChild(card)
  }
}

async function saveTemplate(overwrite) {
  const payload = exportDrawnFish(220)
  if (!payload) {
    setHint('画布还是空的，先画几笔再保存吧', true)
    return false
  }
  if (overwrite && state.editingId) payload.id = state.editingId
  const res = await window.aq.saveDrawnTemplate(payload)
  if (!res || !res.ok) {
    setHint('保存失败：图案数据过大，请擦除部分内容后再试', true)
    return false
  }
  state.templates = Array.isArray(res.templates) ? res.templates : state.templates
  if (res.item && res.item.id) state.editingId = res.item.id
  clearToneState()
  renderLibrary()
  updateButtons()
  setHint(overwrite ? '已更新保存鱼库中的这条鱼' : '已保存到我的鱼库，下次可直接选用')
  return true
}

// ---------------------------------------------------------------- 事件绑定

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  // 若正在预览调色结果，落笔时把当前调色结果固化到画布再继续手绘
  if (state.toneBase) clearToneState()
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

hueSlider.addEventListener('input', () => {
  if (!hasAnyInk()) return
  ensureToneBase()
  state.hueDeg = Number(hueSlider.value) || 0
  hueValEl.textContent = `${state.hueDeg}°`
  applyTonePreview()
})

tintBtn.addEventListener('click', () => {
  if (!hasAnyInk()) return
  ensureToneBase()
  state.tintHex = tintPicker.value
  state.hueDeg = 0
  hueSlider.value = '0'
  hueValEl.textContent = '0°'
  applyTonePreview()
  setHint('已按所选颜色换主色，可再拖色相微调或点「原色」还原')
})

resetToneBtn.addEventListener('click', () => {
  resetTone()
  setHint('已还原至调色前原色')
})

document.getElementById('species-opts').addEventListener('click', (e) => {
  const btn = e.target.closest('.species-btn')
  if (!btn) return
  setSpecies(btn.dataset.species)
})

undoBtn.addEventListener('click', undo)
clearBtn.addEventListener('click', clearCanvas)
saveTplBtn.addEventListener('click', () => saveTemplate(false))
updateTplBtn.addEventListener('click', () => saveTemplate(true))
cancelBtn.addEventListener('click', () => window.aq.closeDrawer())
closeBtn.addEventListener('click', () => window.aq.closeDrawer())

submitBtn.addEventListener('click', async () => {
  const fish = exportDrawnFish(128)
  if (!fish) {
    setHint('画布还是空的，先画几笔再放进鱼缸吧', true)
    return
  }
  submitBtn.disabled = true
  // 新画的鱼默认同时保存进鱼库（若勾选），方便下次直接放或改色
  if (!state.editingId && autoSaveChk.checked) {
    const tpl = exportDrawnFish(220)
    if (tpl) await window.aq.saveDrawnTemplate(tpl)
  }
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
    const [meta, templates] = await Promise.all([
      window.aq.getDrawerMeta(),
      window.aq.listDrawnTemplates ? window.aq.listDrawnTemplates() : Promise.resolve([]),
    ])
    state.templates = Array.isArray(templates) ? templates : []
    renderLibrary()
    if (meta && meta.fishCount >= meta.maxFish) {
      state.defaultHint = `缸内已有 ${meta.maxFish} 条鱼，放进将替换一条已有小鱼`
      setHint(state.defaultHint, true)
    }
  } catch (err) {
    renderLibrary()
  }
}

boot()
