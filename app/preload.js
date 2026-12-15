'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('aq', {
  load: () => ipcRenderer.invoke('aq:load'),
  save: (patch) => ipcRenderer.invoke('aq:save', patch),
  dragStart: () => ipcRenderer.invoke('aq:drag-start'),
  dragEnd: () => ipcRenderer.invoke('aq:drag-end'),
  setSize: (name) => ipcRenderer.invoke('aq:set-size', name),
  setTheme: (value) => ipcRenderer.invoke('aq:theme', value),
  setEffects: (value) => ipcRenderer.invoke('aq:effects', value),
  listThemePacks: () => ipcRenderer.invoke('aq:theme-packs'),
  openThemesFolder: () => ipcRenderer.invoke('aq:themes-folder'),
  setTop: (value) => ipcRenderer.invoke('aq:top', value),
  quit: () => ipcRenderer.invoke('aq:quit'),
  openManual: () => ipcRenderer.invoke('aq:manual'),
  openDrawer: (meta) => ipcRenderer.invoke('aq:open-drawer', meta),
  getDrawerMeta: () => ipcRenderer.invoke('aq:drawer-meta'),
  listDrawnTemplates: () => ipcRenderer.invoke('aq:list-drawn-templates'),
  saveDrawnTemplate: (tpl) => ipcRenderer.invoke('aq:save-drawn-template', tpl),
  deleteDrawnTemplate: (id) => ipcRenderer.invoke('aq:delete-drawn-template', id),
  submitDrawnFish: (fish) => ipcRenderer.invoke('aq:submit-drawn-fish', fish),
  closeDrawer: () => ipcRenderer.invoke('aq:close-drawer'),
  onDrawnFish: (cb) => {
    if (typeof cb !== 'function') return () => {}
    const handler = (_e, fish) => cb(fish)
    ipcRenderer.on('aq:drawn-fish', handler)
    return () => ipcRenderer.removeListener('aq:drawn-fish', handler)
  },
})
