import { useState, useEffect, useCallback, useRef } from 'react'
import './App.css'

const api = window.electronAPI

function formatDuration(ms) {
  const m = Math.floor(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60}m` : `${m}m`
}

function fmtBalance(balance) {
  if (!balance || !balance.balance_infos) return null
  const cny = balance.balance_infos.find(x => x.currency === 'CNY')
  return cny ? `¥${Number(cny.total_balance).toFixed(2)}` : null
}

const STATE_LABELS = { red: '思考中', yellow: '等待输入', green: '就绪' }

export default function App() {
  const [state, setState] = useState('green')
  const [theme, setTheme] = useState('dark')
  const [style, setStyle] = useState('triple')
  const [model, setModel] = useState('...')
  const [balance, setBalance] = useState(null)
  const [stats, setStats] = useState(null)
  const [muted, setMuted] = useState(false)
  const containerRef = useRef(null)

  // Apply theme class
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light')
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  // Initialize from main process
  useEffect(() => {
    async function init() {
      const [t, s, m, b, st, mu] = await Promise.all([
        api.getTheme(), api.getStyle(), api.getModel(),
        api.getBalance(), api.getTodayStats(), api.getMute(),
      ])
      setTheme(t); setStyle(s); setModel(m); setBalance(b); setStats(st); setMuted(mu)
    }
    init()
  }, [])

  // Update window height when style changes
  useEffect(() => {
    if (containerRef.current) {
      const h = containerRef.current.scrollHeight
      api.setWindowHeight(h)
    }
  }, [style])

  // Listen for state changes from main process
  useEffect(() => {
    const unsub = api.onStateChange((newState) => setState(newState))
    return unsub
  }, [])

  useEffect(() => {
    const unsub = api.onThemeChange((t) => setTheme(t))
    return unsub
  }, [])

  useEffect(() => {
    const unsub = api.onStyleChange((s) => setStyle(s))
    return unsub
  }, [])

  useEffect(() => {
    const unsub = api.onBalanceUpdate((b) => setBalance(b))
    return unsub
  }, [])

  // Refresh info periodically
  useEffect(() => {
    async function refresh() {
      const [m, b, s] = await Promise.all([
        api.getModel(), api.getBalance(), api.getTodayStats()
      ])
      setModel(m); setBalance(b); setStats(s)
    }
    const id = setInterval(refresh, 60000)
    return () => clearInterval(id)
  }, [])

  const handleLightClick = useCallback((color) => {
    if (muted) return
    let next = color
    if (style === 'single') {
      const order = ['green', 'yellow', 'red']
      const idx = order.indexOf(state)
      next = order[(idx + 1) % 3]
    }
    api.setState(next)
  }, [state, style, muted])

  if (!api) {
    return <div className="app">请在 Electron 环境中运行</div>
  }

  const isTriple = style === 'triple'

  return (
    <div className={`app theme-${theme}`} ref={containerRef}>
      <div className={`lights ${isTriple ? 'triple' : 'single'}`}>
        {isTriple ? (
          <>
            <button
              className={`light red ${state === 'red' ? 'on' : ''}`}
              onClick={() => handleLightClick('red')}
              title="思考中"
            >
              <span className="dot" />
            </button>
            <button
              className={`light yellow ${state === 'yellow' ? 'on' : ''}`}
              onClick={() => handleLightClick('yellow')}
              title="等待输入"
            >
              <span className="dot" />
            </button>
            <button
              className={`light green ${state === 'green' ? 'on' : ''}`}
              onClick={() => handleLightClick('green')}
              title="就绪"
            >
              <span className="dot" />
            </button>
          </>
        ) : (
          <button
            className={`light single ${state}`}
            onClick={() => handleLightClick(state)}
            title={STATE_LABELS[state]}
          >
            <span className={`dot ${state}-on`} />
          </button>
        )}
      </div>

      <div className="info-bar">
        <div className="state-label">{STATE_LABELS[state]}</div>
        {model && model !== 'unknown' && (
          <div className="info-row model">{model}</div>
        )}
        {fmtBalance(balance) && (
          <div className="info-row balance">{fmtBalance(balance)}</div>
        )}
        {stats && (stats.redCount + stats.greenCount > 0) && (
          <div className="info-row stats">
            {stats.redCount}/{stats.greenCount} {formatDuration(stats.redDuration)}
          </div>
        )}
      </div>
    </div>
  )
}
