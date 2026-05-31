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

function Dog({ state, theme }) {
  const happy = state === 'green'
  const thinking = state === 'red'
  const strokeClr = theme === 'dark' ? '#d4ccbb' : '#6b5c4a'
  const fillClr   = theme === 'dark' ? '#2a2520' : '#fef9f2'
  const earFill   = theme === 'dark' ? '#3a3228' : '#f5e6d3'
  const blushClr  = theme === 'dark' ? '#553333' : '#ffcccc'
  const darkClr   = theme === 'dark' ? '#e8dcc8' : '#5d4e37'
  const noseClr   = theme === 'dark' ? '#e8dcc8' : '#5d4e37'
  const noseHighlight = theme === 'dark' ? '#444' : '#fff'

  return (
    <div className="dog-container">
      <svg viewBox="0 0 120 110" className="dog-svg" xmlns="http://www.w3.org/2000/svg">
        {/* Tail - placed behind body */}
        <g className={`dog-tail ${state}`}>
          <path d="M95 62 Q108 50 105 35" fill="none" stroke={strokeClr} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M105 35 Q108 28 104 22" fill="none" stroke={strokeClr} strokeWidth="2" strokeLinecap="round" />
        </g>
        {/* Body */}
        <ellipse cx="72" cy="75" rx="34" ry="26" fill={fillClr} stroke={strokeClr} strokeWidth="2" />
        {/* Back legs */}
        <ellipse cx="60" cy="98" rx="10" ry="8" fill={fillClr} stroke={strokeClr} strokeWidth="1.8" />
        <ellipse cx="80" cy="98" rx="10" ry="8" fill={fillClr} stroke={strokeClr} strokeWidth="1.8" />
        {/* Front legs */}
        <ellipse cx="38" cy="96" rx="8" ry="10" fill={fillClr} stroke={strokeClr} strokeWidth="1.8" />
        <ellipse cx="22" cy="92" rx="8" ry="10" fill={fillClr} stroke={strokeClr} strokeWidth="1.8" />
        {/* Left ear */}
        <ellipse cx="12" cy="22" rx="13" ry="15" fill={earFill} stroke={strokeClr} strokeWidth="1.8" />
        {/* Right ear */}
        <ellipse cx="62" cy="12" rx="13" ry="15" fill={earFill} stroke={strokeClr} strokeWidth="1.8" />
        {/* Head */}
        <ellipse cx="36" cy="48" rx="36" ry="34" fill={fillClr} stroke={strokeClr} strokeWidth="2" />
        {/* Blush */}
        <ellipse cx="14" cy="54" rx="7" ry="4.5" fill={blushClr} opacity="0.5" />
        <ellipse cx="56" cy="50" rx="7" ry="4.5" fill={blushClr} opacity="0.5" />
        {/* Eyes */}
        {happy ? (
          <>
            <path d="M8 44 Q13 38 18 44" fill="none" stroke={darkClr} strokeWidth="2" strokeLinecap="round" />
            <path d="M48 40 Q53 34 58 40" fill="none" stroke={darkClr} strokeWidth="2" strokeLinecap="round" />
          </>
        ) : thinking ? (
          <>
            <circle cx="13" cy="44" r="4" fill={darkClr} />
            <circle cx="53" cy="40" r="4" fill={darkClr} />
            <circle cx="14.5" cy="42.5" r="1.5" fill={fillClr} />
            <circle cx="54.5" cy="38.5" r="1.5" fill={fillClr} />
            {/* Eyebrows - thinking */}
            <line x1="6" y1="34" x2="18" y2="36" stroke={strokeClr} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="60" y1="32" x2="48" y2="34" stroke={strokeClr} strokeWidth="1.8" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="13" cy="44" r="4" fill={darkClr} />
            <circle cx="53" cy="40" r="4" fill={darkClr} />
            <circle cx="14.5" cy="42.5" r="1.5" fill={fillClr} />
            <circle cx="54.5" cy="38.5" r="1.5" fill={fillClr} />
          </>
        )}
        {/* Nose */}
        <ellipse cx="36" cy="55" rx="5.5" ry="4" fill={noseClr} />
        <ellipse cx="35" cy="53.5" rx="2" ry="1.3" fill={noseHighlight} opacity="0.4" />
        {/* Mouth */}
        <path
          d={happy ? "M26 62 Q36 71 46 62" : thinking ? "M30 63 Q36 65 42 63" : "M28 62 Q36 68 44 62"}
          fill="none" stroke={darkClr} strokeWidth="1.5" strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

let _audioCtx = null
function getAudioCtx() {
  if (!_audioCtx || _audioCtx.state === 'closed') {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  }
  if (_audioCtx.state === 'suspended') {
    _audioCtx.resume()
  }
  return _audioCtx
}

function playBeep(freq, duration, type = 'sine') {
  try {
    const ctx = getAudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    osc.stop(ctx.currentTime + duration)
  } catch {}
}

export default function App() {
  const [state, setState] = useState('green')
  const [theme, setTheme] = useState('dark')
  const [style, setStyle] = useState('triple')
  const [model, setModel] = useState('...')
  const [balance, setBalance] = useState(null)
  const [stats, setStats] = useState(null)
  const [muted, setMuted] = useState(false)
  const containerRef = useRef(null)

  // Apply theme to root elements
  useEffect(() => {
    const isLight = theme === 'light'
    const rootBg = isLight ? '#f2f2f6' : '#1a1a20'
    document.documentElement.style.background = rootBg
    document.body.style.background = rootBg
    const root = document.getElementById('root')
    if (root) root.style.background = rootBg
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

  // Update window height when style or theme changes
  useEffect(() => {
    if (containerRef.current) {
      const h = containerRef.current.scrollHeight
      api.setWindowHeight(h)
    }
  }, [style, theme])

  // Listen for state changes from main process
  useEffect(() => {
    const unsub = api.onStateChange((newState) => {
      if (!muted) {
        if (newState === 'red') playBeep(800, 0.15, 'sine')
        else if (newState === 'yellow') playBeep(1000, 0.25, 'triangle')
        else if (newState === 'green') playBeep(600, 0.12, 'sine')
      }
      setState(newState)
    })
    return unsub
  }, [muted])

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

  const handleLightClick = useCallback((nextState) => {
    if (style === 'single') {
      const order = ['green', 'yellow', 'red']
      nextState = order[(order.indexOf(state) + 1) % 3]
    }
    api.setState(nextState)
  }, [state, style])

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
        <div className="top-row">
          <div className="state-label">{STATE_LABELS[state]}</div>
          <button
            className={`mute-btn ${muted ? 'muted' : ''}`}
            onClick={() => { api.setMute(!muted); setMuted(!muted) }}
            title={muted ? '取消静音' : '静音'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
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

      <Dog state={state} theme={theme} />
    </div>
  )
}
