const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')

let mainWin = null
let tray = null

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) { app.quit(); return }

app.on('second-instance', () => {
  if (mainWin) {
    if (mainWin.isMinimized()) mainWin.restore()
    mainWin.focus()
  }
})

const TMP          = process.platform === 'win32' ? path.join(os.homedir(), '.claude') : '/tmp'
const STATE_FILE   = path.join(TMP, 'cc_traffic_light_state')
const PID_FILE     = path.join(TMP, 'cc_traffic_light_electron.pid')
const THEME_FILE   = path.join(TMP, 'cc_traffic_light_theme')
const MUTE_FILE    = path.join(TMP, 'cc_traffic_light_mute')
const STYLE_FILE   = path.join(TMP, 'cc_traffic_light_style')
const STATS_FILE   = path.join(os.homedir(), '.claude', 'cc_traffic_light_stats.json')
const BALANCE_FILE = path.join(os.homedir(), '.claude', 'cc_traffic_light_balance.json')
const MODEL_FILE   = path.join(os.homedir(), '.claude', 'cc_traffic_light_model')
const SETTINGS_FILE = path.join(os.homedir(), '.claude', 'settings.json')
const distPath     = path.join(__dirname, '../dist/index.html')
const isDev        = !fs.existsSync(distPath)

const TRAY_ICON_B64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAARklEQVR4nGNgIAD+WxvcIaQGp0Z0TD8DsGmmiiHkeWE+F5kGgDSiYfoZgE0zVQwhywsGFyPIMwCkER3TzwBsmqliCE28AAC/pr8bZBUK/QAAAABJRU5ErkJggg=='

function readTheme() {
  try {
    const t = fs.existsSync(THEME_FILE) ? fs.readFileSync(THEME_FILE, 'utf-8').trim() : ''
    return (t === 'light' || t === 'dark') ? t : 'dark'
  } catch { return 'dark' }
}

function readMute() {
  try {
    return fs.existsSync(MUTE_FILE) && fs.readFileSync(MUTE_FILE, 'utf-8').trim() === 'true'
  } catch { return false }
}

function readStyle() {
  try {
    const s = fs.existsSync(STYLE_FILE) ? fs.readFileSync(STYLE_FILE, 'utf-8').trim() : ''
    return s === 'single' ? 'single' : 'triple'
  } catch { return 'triple' }
}

function getToday() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function readStats() {
  try {
    return fs.existsSync(STATS_FILE) ? JSON.parse(fs.readFileSync(STATS_FILE, 'utf-8')) : {}
  } catch { return {} }
}

function saveStats(stats) {
  try {
    fs.mkdirSync(path.dirname(STATS_FILE), { recursive: true })
    fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2))
  } catch {}
}

function recordStateChange(newState, prevState, redStartTime) {
  const today = getToday()
  const stats = readStats()
  if (!stats[today]) stats[today] = { redCount: 0, greenCount: 0, redDuration: 0 }
  if (newState === 'red') {
    stats[today].redCount++
  } else if (newState === 'green') {
    stats[today].greenCount++
    if (prevState === 'red' && redStartTime) {
      stats[today].redDuration += Date.now() - redStartTime
    }
  }
  saveStats(stats)
}

function getModel() {
  try {
    if (fs.existsSync(MODEL_FILE)) {
      const m = fs.readFileSync(MODEL_FILE, 'utf-8').trim()
      if (m) return m
    }
  } catch {}
  const s = readSettings()
  return (s.env && s.env.ANTHROPIC_MODEL) || process.env.ANTHROPIC_MODEL || 'unknown'
}

function readSettings() {
  try {
    return fs.existsSync(SETTINGS_FILE) ? JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) : {}
  } catch { return {} }
}

function getAuthToken() {
  const s = readSettings()
  return (s.env && s.env.ANTHROPIC_AUTH_TOKEN) || process.env.ANTHROPIC_AUTH_TOKEN || ''
}

function fetchBalance() {
  const token = getAuthToken()
  if (!token) return
  const https = require('https')
  const req = https.get('https://api.deepseek.com/user/balance', {
    headers: { Authorization: `Bearer ${token}` }
  }, (res) => {
    let data = ''
    res.on('data', chunk => { data += chunk })
    res.on('end', () => {
      try {
        const balance = JSON.parse(data)
        balance._ts = Date.now()
        fs.mkdirSync(path.dirname(BALANCE_FILE), { recursive: true })
        fs.writeFileSync(BALANCE_FILE, JSON.stringify(balance))
        if (mainWin) mainWin.webContents.send('balance-update', balance)
      } catch {}
    })
  })
  req.on('error', () => {})
  req.setTimeout(10000, () => req.destroy())
}

function readBalance() {
  try {
    return fs.existsSync(BALANCE_FILE) ? JSON.parse(fs.readFileSync(BALANCE_FILE, 'utf-8')) : null
  } catch { return null }
}

function getTodayStats() {
  const today = getToday()
  const stats = readStats()
  return stats[today] || { redCount: 0, greenCount: 0, redDuration: 0 }
}

function getClaudeSettingsPath() {
  const candidates = [
    path.join(os.homedir(), '.claude', 'settings.json'),
  ]
  if (process.platform === 'win32') {
    const appdata = process.env.APPDATA || ''
    const localappdata = process.env.LOCALAPPDATA || ''
    candidates.push(
      path.join(appdata, 'Claude Code', 'settings.json'),
      path.join(appdata, 'Claude', 'settings.json'),
      path.join(localappdata, 'Claude Code', 'settings.json'),
      path.join(localappdata, 'AnthropicClaude', 'settings.json'),
    )
  }
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return candidates[0]
}

function setupClaudeHooks() {
  const settingsPath = getClaudeSettingsPath()
  const settingsDir  = path.dirname(settingsPath)

  const isWin = process.platform === 'win32'
  const stateCmd = (color) => isWin
    ? `powershell -Command "Set-Content '${STATE_FILE.replace(/\\\\/g, '/')}' '${color}'"`
    : `echo ${color} > ${STATE_FILE}`

  const HOOKS_TO_ADD = [
    { event: 'UserPromptSubmit', matcher: '',               command: stateCmd('red')    },
    { event: 'Stop',             matcher: '',               command: stateCmd('green')  },
    { event: 'PreToolUse',       matcher: 'AskUserQuestion', command: stateCmd('yellow') },
  ]
  if (isWin) {
    const exePath = process.execPath
    HOOKS_TO_ADD.push({
      event: 'SessionStart', matcher: '',
      command: `cmd /c start \"\" \"${exePath}\"`,
    })
  }
  const EVENTS_TO_CLEAN = ['UserPromptSubmit', 'Stop', 'PreToolUse', 'Elicitation', 'SessionStart']

  let settings = {}
  try {
    if (fs.existsSync(settingsPath)) {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'))
    }
  } catch {
    settings = {}
  }

  if (!settings.hooks) settings.hooks = {}

  let changed = false
  for (const event of EVENTS_TO_CLEAN) {
    if (!Array.isArray(settings.hooks[event])) continue
    const before = settings.hooks[event].length
    settings.hooks[event] = settings.hooks[event].filter(h => {
      if (!Array.isArray(h.hooks)) return true
      return !h.hooks.some(hh => {
        if (typeof hh.command !== 'string') return false
        return hh.command.includes('cc_traffic_light_state') ||
               hh.command.includes('CC 红绿灯.exe')
      })
    })
    if (settings.hooks[event].length !== before) changed = true
    if (settings.hooks[event].length === 0) delete settings.hooks[event]
  }

  for (const { event, matcher, command } of HOOKS_TO_ADD) {
    if (!Array.isArray(settings.hooks[event])) settings.hooks[event] = []
    const alreadyExists = settings.hooks[event].some(h =>
      Array.isArray(h.hooks) && h.hooks.some(hh => hh.command === command)
    )
    if (!alreadyExists) {
      settings.hooks[event].push({ matcher, hooks: [{ type: 'command', command }] })
      changed = true
    }
  }

  if (changed) {
    try {
      fs.mkdirSync(settingsDir, { recursive: true })
      fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')
      lastConfiguredSettingsPath = settingsPath
    } catch (e) {
      const { dialog } = require('electron')
      dialog.showErrorBox('CC 红绿灯', `自动配置失败，请手动添加 hooks：\n${e.message}\n\n配置文件路径：${settingsPath}`)
    }
  } else {
    lastConfiguredSettingsPath = settingsPath
  }
}

let lastConfiguredSettingsPath = ''

function buildAppMenu(currentTheme) {
  return Menu.buildFromTemplate([
    {
      label: 'CC 红绿灯',
      submenu: [
        { label: '关于 CC 红绿灯', role: 'about' },
        { type: 'separator' },
        {
          label: currentTheme === 'dark' ? '切换浅色模式' : '切换深色模式',
          click: () => {
            const next = currentTheme === 'dark' ? 'light' : 'dark'
            try { fs.writeFileSync(THEME_FILE, next) } catch {}
            if (mainWin) mainWin.webContents.send('theme-change', next)
            Menu.setApplicationMenu(buildAppMenu(next))
          }
        },
        { type: 'separator' },
        { label: '隐藏', role: 'hide' },
        { label: '退出', accelerator: 'Cmd+Q', click: () => app.quit() }
      ]
    },
    {
      label: '灯色',
      submenu: [
        { label: '🔴  红灯（思考中）', click: () => { try { fs.writeFileSync(STATE_FILE, 'red') } catch {} } },
        { label: '🟡  黄灯（等待中）', click: () => { try { fs.writeFileSync(STATE_FILE, 'yellow') } catch {} } },
        { label: '🟢  绿灯（已完成）', click: () => { try { fs.writeFileSync(STATE_FILE, 'green') } catch {} } },
      ]
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', role: 'minimize' },
        { type: 'separator' },
        { label: '退出', accelerator: 'Cmd+Q', click: () => app.quit() }
      ]
    }
  ])
}

function buildTrayMenu(currentTheme, currentStyle) {
  const isSingle = currentStyle === 'single'
  return Menu.buildFromTemplate([
    { label: '切换到红灯', click: () => { try { fs.writeFileSync(STATE_FILE, 'red') } catch {} } },
    { label: '切换到黄灯', click: () => { try { fs.writeFileSync(STATE_FILE, 'yellow') } catch {} } },
    { label: '切换到绿灯', click: () => { try { fs.writeFileSync(STATE_FILE, 'green') } catch {} } },
    { type: 'separator' },
    {
      label: isSingle ? '切换到三灯样式' : '切换到单灯样式',
      click: () => {
        const next = isSingle ? 'triple' : 'single'
        try { fs.writeFileSync(STYLE_FILE, next) } catch {}
        if (mainWin) mainWin.webContents.send('style-change', next)
        tray.setContextMenu(buildTrayMenu(currentTheme, next))
      }
    },
    { type: 'separator' },
    {
      label: '查看配置路径',
      click: () => {
        const { dialog, shell } = require('electron')
        const p = lastConfiguredSettingsPath || getClaudeSettingsPath()
        dialog.showMessageBox({
          type: 'info',
          title: 'CC 红绿灯 — 配置路径',
          message: 'Hooks 已写入以下文件：',
          detail: p + '\n\n如果红绿灯不响应，请确认 Claude Code 读取的是这个文件。\n点击"打开文件"可直接查看内容。',
          buttons: ['打开文件', '关闭'],
          defaultId: 1,
        }).then(({ response }) => { if (response === 0) shell.openPath(p) })
      }
    },
    {
      label: '重新写入配置',
      click: () => {
        setupClaudeHooks()
        const { dialog } = require('electron')
        dialog.showMessageBox({
          type: 'info',
          title: 'CC 红绿灯',
          message: '配置已重新写入',
          detail: lastConfiguredSettingsPath || getClaudeSettingsPath(),
          buttons: ['确定'],
        })
      }
    },
    { type: 'separator' },
    {
      label: currentTheme === 'dark' ? '切换浅色模式' : '切换深色模式',
      click: () => {
        const next = currentTheme === 'dark' ? 'light' : 'dark'
        try { fs.writeFileSync(THEME_FILE, next) } catch {}
        if (mainWin) mainWin.webContents.send('theme-change', next)
        tray.setContextMenu(buildTrayMenu(next, currentStyle))
        Menu.setApplicationMenu(buildAppMenu(next))
      }
    },
    { type: 'separator' },
    {
      label: '本周周报',
      click: () => {
        const { dialog } = require('electron')
        const stats = readStats()
        const today = new Date()
        const dow = today.getDay() || 7
        let totalRed = 0, totalGreen = 0, totalDuration = 0
        for (let i = 1; i <= dow; i++) {
          const d = new Date(today)
          d.setDate(today.getDate() - (dow - i))
          const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
          const day = stats[key]
          if (day) {
            totalRed      += day.redCount   || 0
            totalGreen    += day.greenCount  || 0
            totalDuration += day.redDuration || 0
          }
        }
        const h = Math.floor(totalDuration / 3600000)
        const m = Math.floor((totalDuration % 3600000) / 60000)
        const durStr = h > 0 ? `${h} 小时 ${m} 分钟` : `${m} 分钟`
        dialog.showMessageBox({
          type: 'info',
          title: '本周周报',
          message: '本周 Claude Code 使用情况',
          detail: `思考次数：${totalRed} 次\n回复次数：${totalGreen} 次\n思考总时长：${durStr}`,
          buttons: ['好的'],
        })
      }
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() }
  ])
}

function createWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize

  const POS_FILE = path.join(require('os').tmpdir(), 'cc_traffic_light_pos')
  let wx = sw - 120, wy = 80
  try {
    if (fs.existsSync(POS_FILE)) {
      const [px, py] = fs.readFileSync(POS_FILE, 'utf-8').split(',').map(Number)
      if (px >= 0 && px < sw - 20 && py >= 0 && py < sh - 20) { wx = px; wy = py }
    }
  } catch {}

  mainWin = new BrowserWindow({
    width: 100,
    height: 236,
    x: wx,
    y: wy,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: false
    }
  })

  mainWin.setAlwaysOnTop(true, 'floating')
  mainWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  if (isDev) {
    mainWin.loadURL('http://localhost:5173')
  } else {
    mainWin.loadFile(distPath)
  }

  let lastState = ''
  let lastTheme = readTheme()
  let redStartTime = null

  const poll = setInterval(() => {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const state = fs.readFileSync(STATE_FILE, 'utf-8').trim()
        if (state !== lastState) {
          recordStateChange(state, lastState, redStartTime)
          if (state === 'red') redStartTime = Date.now()
          else redStartTime = null
          lastState = state
          mainWin.webContents.send('state-change', state)
        }
      }
    } catch {}
  }, 300)

  mainWin.on('closed', () => { clearInterval(poll); mainWin = null })
  mainWin.on('moved', () => {
    try {
      const [x, y] = mainWin.getPosition()
      fs.writeFileSync(path.join(require('os').tmpdir(), 'cc_traffic_light_pos'), `${x},${y}`)
    } catch {}
  })

  ipcMain.on('set-state', (_, state) => {
    if (!['red', 'yellow', 'green'].includes(state)) return
    try { fs.writeFileSync(STATE_FILE, state); lastState = state } catch {}
  })

  ipcMain.on('focus-app', () => {
    app.focus({ steal: true })
    if (mainWin) mainWin.focus()
  })

  ipcMain.on('quit', () => app.quit())

  ipcMain.handle('get-theme', () => readTheme())
  ipcMain.handle('get-mute', () => readMute())

  ipcMain.on('set-mute', (_, muted) => {
    try { fs.writeFileSync(MUTE_FILE, muted ? 'true' : 'false') } catch {}
  })

  ipcMain.on('set-window-height', (_, h) => {
    if (mainWin) mainWin.setSize(100, h + 16)
  })

  ipcMain.on('set-theme', (_, theme) => {
    lastTheme = theme
    try { fs.writeFileSync(THEME_FILE, theme) } catch {}
    if (tray) tray.setContextMenu(buildTrayMenu(theme, readStyle()))
    Menu.setApplicationMenu(buildAppMenu(theme))
  })

  ipcMain.handle('get-style', () => readStyle())

  ipcMain.on('set-style', (_, style) => {
    try { fs.writeFileSync(STYLE_FILE, style) } catch {}
    if (tray) tray.setContextMenu(buildTrayMenu(readTheme(), style))
  })

  ipcMain.handle('get-stats', () => readStats())
  ipcMain.handle('get-model', () => getModel())
  ipcMain.handle('get-balance', () => readBalance())
  ipcMain.handle('get-today-stats', () => getTodayStats())
  ipcMain.handle('refresh-balance', () => { fetchBalance(); return readBalance() })
}

app.whenReady().then(() => {
  try { fs.mkdirSync(TMP, { recursive: true }) } catch {}

  setupClaudeHooks()

  try { fs.writeFileSync(PID_FILE, process.pid.toString()) } catch {}

  const theme = readTheme()
  const style = readStyle()

  Menu.setApplicationMenu(buildAppMenu(theme))

  const icon = nativeImage.createFromDataURL(`data:image/png;base64,${TRAY_ICON_B64}`)
  tray = new Tray(icon)
  tray.setToolTip('CC 红绿灯')
  tray.setContextMenu(buildTrayMenu(theme, style))

  createWindow()

  fetchBalance()
  setInterval(fetchBalance, 5 * 60 * 1000)
})

app.on('will-quit', () => {
  try { fs.unlinkSync(PID_FILE) } catch {}
})

app.on('window-all-closed', () => app.quit())
