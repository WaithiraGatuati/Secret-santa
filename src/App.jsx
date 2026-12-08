import { useCallback, useEffect, useMemo, useState } from 'react'
import confetti from 'canvas-confetti'
import { rpc } from './supabase'
import { daysUntil, downloadIcs, getToken, parseNames, saveToken } from './lib'

function Snow() {
  const flakes = useMemo(
    () => Array.from({ length: 28 }, () => ({
      left: Math.random() * 100,
      size: 4 + Math.random() * 6,
      dur: 8 + Math.random() * 10,
      delay: -Math.random() * 15
    })), [])
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <span key={i} style={{ left: `${f.left}%`, width: f.size, height: f.size, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }} />
      ))}
    </div>
  )
}

export default function App() {
  const [code, setCode] = useState(new URLSearchParams(location.search).get('g')?.toUpperCase() || '')
  const open = (c) => { history.pushState({}, '', c ? `?g=${c}` : location.pathname); setCode(c) }
  return (
    <>
      <Snow />
      <main>{code ? <Group code={code} onExit={() => open('')} /> : <Home onOpen={open} />}</main>
    </>
  )
}

function Home({ onOpen }) {
  const [mode, setMode] = useState('create')
  const [family, setFamily] = useState('')
  const [names, setNames] = useState('')
  const [budget, setBudget] = useState('')
  const [date, setDate] = useState('')
  const [join, setJoin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const list = parseNames(names)
      if (!family.trim()) throw new Error('Enter your family name.')
      if (list.length < 3) throw new Error('Add at least 3 names, one per line.')
      const r = await rpc('create_group', { p_family: family.trim(), p_names: list, p_budget: budget || null, p_date: date || null })
      saveToken(r.code, r.admin_token)
      onOpen(r.code)
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  return (
    <section className="card">
      <h1>Secret Santa 🎅</h1>
      <p className="lead">Draw names for your family. Everyone rolls in private, and nobody can see who anyone else got.</p>
      <div className="tabs">
        <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Start a family</button>
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>I have a code</button>
      </div>
      {mode === 'create' ? (
        <form onSubmit={create}>
          <label>Family name<input value={family} onChange={(e) => setFamily(e.target.value)} placeholder="The Gatuatis" /></label>
          <label>Who is playing? One name per line<textarea rows={6} value={names} onChange={(e) => setNames(e.target.value)} placeholder={'Mum\nDad\nWanjiru\nKamau'} /></label>
          <div className="row">
            <label>Budget (optional)<input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="KES 1,500" /></label>
            <label>Gift day (optional)<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          {err && <p className="err">{err}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create family'}</button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (join.trim()) onOpen(join.trim().toUpperCase()) }}>
          <label>Family code<input value={join} onChange={(e) => setJoin(e.target.value)} placeholder="A1B2C3" /></label>
          <button className="primary">Open family</button>
        </form>
      )}
    </section>
  )
}

function Group({ code, onExit }) {
  const [g, setG] = useState(null)
  const [err, setErr] = useState('')
  const [who, setWho] = useState(null)
  const [namesText, setNamesText] = useState(null)
  const [copied, setCopied] = useState(false)
  const token = getToken(code)

  const load = useCallback(async () => {
    try {
      const d = await rpc('get_group', { p_code: code })
      if (!d) setErr('No family found with that code.'); else { setG(d); setErr('') }
    } catch (e) { setErr(e.message) }
  }, [code])

  useEffect(() => {
    load()
    const t = setInterval(load, 5000) // everyone sees who has rolled
    return () => clearInterval(t)
  }, [load])

  const admin = async (fn, args = {}) => {
    try { await rpc(fn, { p_code: code, p_token: token, ...args }); setNamesText(null); await load() }
    catch (e) { setErr(e.message) }
  }
  const share = async () => {
    const url = `${location.origin}/?g=${code}`
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { prompt('Copy this link', url) }
  }

  if (!g) return (
    <section className="card">
      <p>{err || 'Loading…'}</p>
      <button onClick={onExit}>Back</button>
    </section>
  )

  const ps = g.participants
  const rolled = ps.filter((p) => p.has_rolled).length
  const days = g.exchange_date ? daysUntil(g.exchange_date) : null

  return (
    <section className="card">
      <h1>Hello, {g.family_name}! 🎄</h1>
      <p className="lead">
        Family code <b className="code">{code}</b>{' '}
        <button className="link" onClick={share}>{copied ? 'Link copied!' : 'Copy invite link'}</button>
      </p>
      {(g.budget || g.exchange_date) && (
        <p className="meta">
          {g.budget && <>Budget: <b>{g.budget}</b>. </>}
          {days !== null && <>Gift day: <b>{g.exchange_date}</b> ({days > 0 ? `${days} days to go` : days === 0 ? 'today!' : 'passed'}). </>}
          {g.exchange_date && <button className="link" onClick={() => downloadIcs(g.family_name, g.exchange_date)}>Add reminder to calendar</button>}
        </p>
      )}
      {err && <p className="err">{err}</p>}

      {g.status === 'setup' ? (
        <>
          <p>{token ? 'Check the list, then start the draw. Nobody can roll until you do.' : 'Waiting for the organizer to start the draw. This page updates by itself.'}</p>
          {token && namesText === null && <button onClick={() => setNamesText(ps.map((p) => p.name).join('\n'))}>Edit names</button>}
          {token && namesText !== null && (
            <>
              <textarea rows={7} value={namesText} onChange={(e) => setNamesText(e.target.value)} />
              <button onClick={() => admin('set_names', { p_names: parseNames(namesText) })}>Save names</button>
            </>
          )}
          <div className="tags">{ps.map((p) => <span key={p.id} className="tag">{p.name}</span>)}</div>
          {token && <button className="primary" onClick={() => window.confirm('Lock the list and start the draw? You cannot add people after this.') && admin('start_draw')}>Start the draw</button>}
        </>
      ) : (
        <>
          <p>Tap your own name to roll. <b>{rolled} of {ps.length}</b> have rolled.</p>
          <div className="tags">
            {ps.map((p) => (
              <button key={p.id} className={`tag ${p.has_rolled ? 'done' : ''}`} onClick={() => setWho(p)}>
                {p.name} {p.has_rolled ? '✓' : ''}
              </button>
            ))}
          </div>
          {rolled === ps.length && <p className="lead">Everyone has rolled. Happy shopping! 🎁</p>}
        </>
      )}

      <div className="foot">
        {token && g.status === 'drawn' && (
          <button className="danger" onClick={() => window.confirm('Reset the draw? All results are wiped and everyone rolls again.') && admin('reset_group')}>Reset for a new round</button>
        )}
        <button className="link" onClick={onExit}>Leave this family</button>
      </div>

      {who && <Roll person={who} onClose={() => { setWho(null); load() }} onRolled={load} />}
    </section>
  )
}

function Roll({ person, onClose, onRolled }) {
  const [pin, setPin] = useState('')
  const [phase, setPhase] = useState('pin') // pin | rolling | reveal
  const [result, setResult] = useState('')
  const [err, setErr] = useState('')
  const [wl, setWl] = useState(null)
  const [mine, setMine] = useState('')
  const [saved, setSaved] = useState(false)
  const first = !person.has_rolled

  const loadWishlist = async () => {
    try {
      const d = await rpc('wishlist_view', { p_participant: person.id, p_pin: pin })
      setWl(d); setMine(d.mine.join('\n'))
    } catch { /* wishlist is optional, ignore */ }
  }

  const saveWishlist = async () => {
    setErr('')
    try {
      await rpc('save_wishlist', { p_participant: person.id, p_pin: pin, p_items: mine.split('\n') })
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } catch (e) { setErr(e.message) }
  }

  const go = async (e) => {
    e.preventDefault(); setErr(''); setPhase('rolling')
    try {
      const [name] = await Promise.all([
        rpc('roll', { p_participant: person.id, p_pin: pin }),
        new Promise((r) => setTimeout(r, first ? 1800 : 400))
      ])
      setResult(name); setPhase('reveal'); onRolled(); loadWishlist()
      if (first) confetti({ particleCount: 160, spread: 85, origin: { y: 0.6 } })
    } catch (e2) { setErr(e2.message); setPhase('pin') }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="modal">
        {phase === 'pin' && (
          <form onSubmit={go}>
            <h2>{first ? `${person.name}, ready to roll?` : `Welcome back, ${person.name}`}</h2>
            <p>{first
              ? 'Choose a 4-digit PIN. You will need it if you want to check your result again. Once you roll, it is final.'
              : 'Enter your PIN to see who you are buying for.'}</p>
            <input className="pin" inputMode="numeric" maxLength={4} autoFocus value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" />
            {err && <p className="err">{err}</p>}
            <button className="primary" disabled={pin.length !== 4}>{first ? 'Roll the dice 🎲' : 'Show me'}</button>
            <button type="button" className="link dark" onClick={onClose}>Cancel</button>
          </form>
        )}
        {phase === 'rolling' && <div className="dice" aria-label="Rolling">🎲</div>}
        {phase === 'reveal' && (
          <>
            <p>You are buying for</p>
            <h2 className="reveal">{result} 🎁</h2>

            {wl && (
              <div className="wish">
                <h3>{result}'s wishlist</h3>
                {wl.theirs.length
                  ? <ul>{wl.theirs.map((t, i) => <li key={i}>{t}</li>)}</ul>
                  : <p className="meta">Nothing yet. Check back later: open your name again and enter your PIN.</p>}

                <h3>Your wishlist</h3>
                <p className="meta">One idea per line. Only the person buying for you can see this.</p>
                <textarea rows={4} value={mine} onChange={(e) => setMine(e.target.value)} placeholder={'A warm scarf\nCookbook\nScented candle'} />
                {err && <p className="err">{err}</p>}
                <button className="primary" type="button" onClick={saveWishlist}>{saved ? 'Saved ✓' : 'Save my wishlist'}</button>
              </div>
            )}

            <p className="meta">Keep it secret! Tap hide before you hand the phone to someone else.</p>
            <button className="primary" onClick={onClose}>Hide and close</button>
          </>
        )}
      </div>
    </div>
  )
}