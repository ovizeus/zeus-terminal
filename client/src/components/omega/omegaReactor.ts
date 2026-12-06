// ════════════════════════════════════════════════════════════════════════════
// [b525] Reactorul Ω — orbul OMEGA in 3D (cerut de operator 6 dec, varianta A).
//   • Ω auriu extrudat, care se leagana incet (nu se intoarce pe muchie)
//   • 5 inele de lumina pe orbite inclinate — culoarea starii (mood), aprinse dupa intensitate
//   • BTC si ETH = sateliti pe orbita; lumina din spate verde/rosu dupa schimbarea pe 24h
//   • un gand nou al lui OMEGA → un val de lumina din miez
// three.js e cel deja servit pentru robotul de pe pagina de pornire (r128) — se incarca
// doar cand se deschide OMEGA. Fara blur/ceata. Daca WebGL nu merge, TheOrb pune orbul vechi.
// Backup: tag pre-b525; orbul vechi traieste in TheOrbFluid.tsx.
// ════════════════════════════════════════════════════════════════════════════

export const THREE_SRC = '/assets/landing/three-r128.min.js'

const GREEN = '#19e08a', RED = '#ff4d6d', GREY = '#8a96a8'

/** Lumina satelitului dupa schimbarea pe 24h (%). */
export function satColor(chg: number | null | undefined): string {
  if (chg == null || !Number.isFinite(chg)) return GREY
  return chg >= 0 ? GREEN : RED
}

/** Opacitatea inelului i la timpul t (s): baza din intensitate + o respiratie lenta, defazata pe inel. */
export function ringOpacity(intensity: number, i: number, t: number): number {
  const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5))
  const base = 0.2 + k * 0.5
  const breathe = 0.08 * Math.sin(t * (0.6 + i * 0.17) + i * 1.3)
  return Math.max(0.12, Math.min(0.95, base + breathe))
}

/** Conturul lui Ω (puncte [x,y], inchis, simetric): arc gros + doua picioare in afara. */
export function omegaOutline(): Array<[number, number]> {
  const cy = 0.2, Ro = 1.2, Ri = 0.84
  const a0 = -50, a1 = 230, N = 40
  const yTop = -0.95, yBot = -1.2
  const rad = (d: number) => (d * Math.PI) / 180
  const pts: Array<[number, number]> = []
  // arcul exterior: dreapta-jos → peste varf → stanga-jos
  for (let i = 0; i <= N; i++) { const a = rad(a0 + ((a1 - a0) * i) / N); pts.push([Ro * Math.cos(a), cy + Ro * Math.sin(a)]) }
  const lo: [number, number] = [Ro * Math.cos(rad(a1)), cy + Ro * Math.sin(rad(a1))]
  const li: [number, number] = [Ri * Math.cos(rad(a1)), cy + Ri * Math.sin(rad(a1))]
  // piciorul stang (spre exterior)
  const legOut = lo[0] - 0.04, legIn = li[0] + 0.15
  pts.push([legOut, yTop], [-1.45, yTop], [-1.45, yBot], [legIn, yBot], [legIn, yTop])
  // arcul interior inapoi: stanga-jos → peste varf → dreapta-jos
  for (let i = 0; i <= N; i++) { const a = rad(a1 - ((a1 - a0) * i) / N); pts.push([Ri * Math.cos(a), cy + Ri * Math.sin(a)]) }
  // piciorul drept = oglinda celui stang, parcurs invers
  pts.push([-legIn, yTop], [-legIn, yBot], [1.45, yBot], [1.45, yTop], [-legOut, yTop])
  // rotunjire ca oglindirea sa fie exacta
  return pts.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6] as [number, number])
}

let _threeP: Promise<any> | null = null
/** Incarca three.js o singura data (acelasi fisier ca robotul). */
export function loadThree(): Promise<any> {
  const w = window as any
  if (w.THREE) return Promise.resolve(w.THREE)
  if (_threeP) return _threeP
  _threeP = new Promise((res, rej) => {
    const sc = document.createElement('script')
    sc.src = THREE_SRC
    sc.async = true
    sc.onload = () => (w.THREE ? res(w.THREE) : rej(new Error('three missing')))
    sc.onerror = () => { _threeP = null; rej(new Error('three load failed')) }
    document.head.appendChild(sc)
  })
  return _threeP
}

export interface ReactorHandle {
  setMood(color: string): void
  setIntensity(k: number): void
  pulse(): void
  setSats(btcChg: number | null, ethChg: number | null): void
  setActive(on: boolean): void
  resize(): void
  stop(): void
}

function _coinTexture(T: any, kind: 'btc' | 'eth'): any {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(98, 82, 10, 128, 128, 124)
  if (kind === 'btc') { grd.addColorStop(0, '#ffe88a'); grd.addColorStop(0.55, '#f7931a'); grd.addColorStop(1, '#9c5a08') }
  else { grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.55, '#cfd3dd'); grd.addColorStop(1, '#7e8493') }
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill()
  g.lineWidth = 5; g.strokeStyle = kind === 'btc' ? '#7a4708' : '#565c6b'; g.stroke()
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke()
  if (kind === 'btc') {
    g.fillStyle = '#fff'; g.font = '900 140px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('₿', 128, 136)
  } else {
    g.save(); g.translate(128, 125); g.scale(2.55, 2.55)
    const poly = (p: number[], col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill() }
    poly([0, -30, -17, 4, 0, -9, 17, 4], '#3a3f4c'); poly([0, -7, -17, 5, 0, 8, 17, 5], '#565c6b'); poly([0, 33, -17, 9, 0, 14, 17, 9], '#3a3f4c')
    g.restore()
  }
  const tex = new T.CanvasTexture(c)
  return tex
}

function _glowTexture(T: any): any {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}

/** Porneste scena pe `canvas`. null daca WebGL nu merge. */
export function startReactor(canvas: HTMLCanvasElement, T: any): ReactorHandle | null {
  let renderer: any
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }) } catch (_) { return null }
  if (!renderer || !renderer.getContext || !renderer.getContext()) return null
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, 1, 0.1, 100)
  camera.position.set(0, 0.35, 10)
  camera.lookAt(0, 0, 0)

  let moodCol = new T.Color('#00d4ff')
  let intensity = 0.5

  // ── lumini
  scene.add(new T.AmbientLight(0xffffff, 0.16))
  const key = new T.PointLight(0xfff1cc, 0.95, 40); key.position.set(4.5, 5, 6); scene.add(key)
  const rim = new T.PointLight(moodCol.getHex(), 1.1, 30); rim.position.set(-4, -1.5, 3); scene.add(rim)
  const back = new T.PointLight(moodCol.getHex(), 0.9, 20); back.position.set(0, 0.5, -3); scene.add(back)

  // ── Ω auriu
  const shape = new T.Shape()
  const pts = omegaOutline()
  shape.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]); shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 3, curveSegments: 12 })
  geo.center()
  const gold = new T.MeshPhongMaterial({ color: 0xb8801f, specular: 0xffe7a0, shininess: 120, emissive: 0x140900 })
  const omega = new T.Mesh(geo, gold)
  omega.scale.setScalar(0.92)
  const omegaG = new T.Group(); omegaG.add(omega); scene.add(omegaG)

  // ── 5 inele (cele 5 inele OMEGA), fiecare pe alta orbita
  const rings: any[] = []
  const beads: any[] = []
  const TILTS = [[1.25, 0.15], [1.05, -0.5], [1.45, 0.65], [0.9, 0.95], [1.6, -0.9]]
  for (let i = 0; i < 5; i++) {
    const r = 1.95 + i * 0.24
    const m = new T.MeshBasicMaterial({ color: moodCol.clone(), transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false })
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.014 + (i % 2) * 0.006, 6, 180), m)
    const g = new T.Group(); g.rotation.set(TILTS[i][0], TILTS[i][1], 0); g.add(ring)
    const bead = new T.Mesh(new T.SphereGeometry(0.055, 12, 12), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }))
    g.add(bead)
    scene.add(g)
    rings.push({ g, ring, m, r, speed: (i % 2 ? -1 : 1) * (0.18 + i * 0.05), phase: i * 1.7 })
    beads.push(bead)
  }

  // ── stele rare pentru adancime
  const N = 220, pos = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, rr = 4 + Math.random() * 6; pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = (Math.random() - 0.5) * 7; pos[i * 3 + 2] = Math.sin(a) * rr - 4 }
  const starGeo = new T.BufferGeometry(); starGeo.setAttribute('position', new T.BufferAttribute(pos, 3))
  const stars = new T.Points(starGeo, new T.PointsMaterial({ color: 0x9fdcff, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false }))
  scene.add(stars)

  // ── sateliti BTC / ETH
  const glowTex = _glowTexture(T)
  const mkSat = (kind: 'btc' | 'eth') => {
    const coin = new T.Sprite(new T.SpriteMaterial({ map: _coinTexture(T, kind), transparent: true, depthWrite: false }))
    coin.scale.set(0.95, 0.95, 1); coin.renderOrder = 3
    const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: new T.Color(GREY), transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, depthTest: false }))
    glow.scale.set(1.75, 1.75, 1); glow.renderOrder = 2
    const g = new T.Group(); g.add(glow); g.add(coin); scene.add(g)
    return { g, glow }
  }
  const btc = mkSat('btc'), eth = mkSat('eth')

  // ── valul de lumina (gand nou)
  const waveMat = new T.MeshBasicMaterial({ color: moodCol.clone(), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })
  const wave = new T.Mesh(new T.RingGeometry(0.92, 1, 96), waveMat)
  scene.add(wave)
  let waveT = -1
  const core = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: moodCol.clone(), transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false }))
  core.scale.set(4.2, 4.2, 1); core.position.z = -0.6; scene.add(core)

  // ── bucla
  let raf = 0, active = true, stopped = false
  let last = performance.now(), t = 0
  const frame = (now: number) => {
    raf = 0
    if (stopped || !active) return
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt
    omegaG.rotation.y = Math.sin(t * 0.45) * 0.55
    omegaG.position.y = Math.sin(t * 0.8) * 0.06
    for (let i = 0; i < 5; i++) {
      const R = rings[i]
      R.g.rotation.z += R.speed * dt
      R.m.opacity = ringOpacity(intensity, i, t)
      const a = t * (0.7 + i * 0.13) + R.phase
      beads[i].position.set(Math.cos(a) * R.r, Math.sin(a) * R.r, 0)
    }
    stars.rotation.y += dt * 0.02
    // sateliti pe o elipsa in jurul lui Ω, in opozitie
    const orbit = (s: any, ph: number) => {
      const a = t * 0.32 + ph
      const x = Math.cos(a) * 2.75, z = Math.sin(a) * 1.6, y = Math.sin(a) * 0.35
      s.g.position.set(x, y, z)
      const sc = 0.85 + (z + 1.6) / 3.2 * 0.35
      s.g.scale.setScalar(sc)
    }
    orbit(btc, 0); orbit(eth, Math.PI)
    core.material.opacity = 0.22 + intensity * 0.22 + 0.06 * Math.sin(t * 1.6)
    if (waveT >= 0) {
      waveT += dt / 1.6
      const k = Math.min(1, waveT)
      wave.scale.setScalar(0.6 + k * 4.2)
      waveMat.opacity = 0.75 * (1 - k)
      if (k >= 1) { waveT = -1; waveMat.opacity = 0 }
    }
    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  const resize = () => {
    const el = canvas.parentElement || canvas
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // la z=10 se vad ~6,1 unitati pe verticala; pe ecran ingust latimea scade → dam camera
    // inapoi cat sa incapa satelitii (±2,75 + moneda) pe orizontala
    camera.position.z = 10 / Math.min(1, (w / h) * 0.85)
    camera.updateProjectionMatrix()
  }
  resize()
  raf = requestAnimationFrame(frame)

  return {
    setMood(c: string) {
      moodCol = new T.Color(c)
      rim.color.copy(moodCol); back.color.copy(moodCol)
      for (const R of rings) R.m.color.copy(moodCol)
      waveMat.color.copy(moodCol); core.material.color.copy(moodCol)
    },
    setIntensity(k: number) { intensity = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0.5)) },
    pulse() { waveT = 0 },
    setSats(b: number | null, e: number | null) { btc.glow.material.color.set(satColor(b)); eth.glow.material.color.set(satColor(e)) },
    setActive(on: boolean) {
      if (on === active) return
      active = on
      if (on && !stopped && !raf) { last = performance.now(); raf = requestAnimationFrame(frame) }
    },
    resize,
    stop() {
      stopped = true
      if (raf) cancelAnimationFrame(raf)
      scene.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose() }
      })
      glowTex.dispose()
      renderer.dispose()
    },
  }
}
