import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const EDGE_PATHS = [
  join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
]
const VIDEO_EXT = ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi', 'ogv', 'ts']
const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus']

export function parseFolder(text: unknown): string {
  return typeof text === 'string' ? text.trim().replace(/^"(.*)"$/, '$1').trim() : ''
}

export function listMedia(folder: string): { path: string; type: 'video' | 'audio' }[] {
  if (!folder || !existsSync(folder) || !statSync(folder).isDirectory()) return []
  return readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => {
      const ext = extname(name).slice(1).toLowerCase()
      const type = AUDIO_EXT.includes(ext) ? 'audio' : VIDEO_EXT.includes(ext) ? 'video' : null
      return type ? { path: join(folder, name), type } : null
    })
    .filter((x): x is { path: string; type: 'video' | 'audio' } => x !== null)
}

export function buildPlayerHtml(files: { path: string; type: 'video' | 'audio' }[], savedJson = '{}'): string {
  const items = files.map((f) => ({ type: f.type, src: pathToFileURL(f.path).href }))
  const json = JSON.stringify(items).replace(/</g, '\\u003c')
  const init = (savedJson || '{}').replace(/</g, '\\u003c')
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>思考中…</title><style>
html,body{margin:0;height:100%;background:#000;overflow:hidden}#stage{position:fixed;inset:0}
video{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
audio{position:fixed;left:5%;bottom:8%;width:90%}</style></head><body><div id="stage"></div><script>
const items = ${json};
const KEY='cartoon-break-state';let saved=${init};try{const ls=JSON.parse(localStorage.getItem(KEY)||'null');if(ls&&ls.t&&(!saved||!saved.t||(ls.ts||0)>(saved.ts||0)))saved=ls}catch{}
let i=Math.min(Math.max(saved.i|0,0),items.length-1),cur=null,run=false;const stage=document.getElementById('stage');
function persist(t){saved.i=i;saved.t=saved.t||{};if(t!==undefined)saved.t[items[i].src]=t;saved.ts=Date.now();try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{}}
function next(){if(cur)persist(cur.currentTime);i=(i+1)%items.length;show()}
function prev(){if(cur)persist(cur.currentTime);i=(i-1+items.length)%items.length;show()}
function playIndex(n){if(cur)persist(cur.currentTime);i=((n%items.length)+items.length)%items.length;show()}
function show(){persist();stage.innerHTML='';const it=items[i],el=document.createElement(it.type);el.controls=true;
const resume=saved.t&&saved.t[it.src];
const seek=()=>{if(resume>0&&(!isFinite(el.duration)||resume<el.duration-0.5))el.currentTime=Math.min(resume,el.duration||resume)};
el.addEventListener('loadedmetadata',seek);
for(const ev of ['timeupdate','seeking','seeked','pause'])el.addEventListener(ev,()=>{if(el.readyState>=1)persist(el.currentTime)});
el.addEventListener('ended',()=>{if(saved.t)delete saved.t[it.src];cur=null;next()});
el.addEventListener('error',()=>setTimeout(next,1500));el.src=it.src;stage.append(el);cur=el;if(el.readyState>=1)seek();if(run)el.play().catch(()=>{})}
function __setRun(on){run=on;if(!cur)return;if(on)cur.play().catch(()=>{});else cur.pause()}
setInterval(()=>{if(cur&&!cur.paused)persist(cur.currentTime)},100);
for(const ev of ['beforeunload','pagehide'])addEventListener(ev,()=>{if(cur)persist(cur.currentTime)});
document.addEventListener('visibilitychange',()=>{if(cur&&document.hidden)persist(cur.currentTime)});
addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='n'||e.key===' '){e.preventDefault();next()}else if(e.key==='ArrowLeft'||e.key==='p'){e.preventDefault();prev()}});
show();</script></body></html>`
}

const FOCUS_ORCA_PS = `Add-Type @'
using System; using System.Runtime.InteropServices;
public static class OrcaFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint fl, UIntPtr ex);
  public static void Focus(IntPtr h) {
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h);
  }
}
'@
$p = Get-Process -Name Orca -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($p) { [OrcaFocus]::Focus($p.MainWindowHandle) }`

// Edge 自我重启，spawn 的 pid 很快退出，按固定 profile 目录找/杀窗口；先关窗让 beforeunload 存进度超时强杀
const KILL_PLAYER_PS = `$procs = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$env:CARTOON_PROFILE*" })
if ($procs.Count -eq 0) { exit }
foreach ($p in $procs) { $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; if ($gp -and $gp.MainWindowHandle -ne 0) { [void]$gp.CloseMainWindow() } }
$deadline = (Get-Date).AddMilliseconds(1200)
while ((Get-Date) -lt $deadline) {
  if (@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$env:CARTOON_PROFILE*" }).Count -eq 0) { exit }
  Start-Sleep -Milliseconds 100
}
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$env:CARTOON_PROFILE*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`

const WINDOW_PS = `Add-Type @'
using System; using System.Runtime.InteropServices;
public static class WinShow {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  public struct RECT { public int L, T, R, B; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  public static int Show(int[] pids, int n) {
    int c = 0;
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(pids, (int)pid) >= 0) {
        RECT r; GetWindowRect(h, out r);
        if (r.R - r.L == 640 && r.B - r.T == 360) {
          ShowWindow(h, n); ShowWindow(h, n);
          if (n == 5) SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 3);
          c++;
        }
      }
      return true;
    }, IntPtr.Zero);
    return c;
  }
}
'@
$deadline = (Get-Date).AddMilliseconds(2000)
while ((Get-Date) -lt $deadline) {
  $pids = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$env:CARTOON_PROFILE*" -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { [int]$_.ProcessId })
  if ($pids.Count -gt 0 -and [WinShow]::Show($pids, [int]$env:CARTOON_SHOW) -gt 0) { exit }
  Start-Sleep -Milliseconds 20
}`

function ps(code: string, env: Record<string, string> = {}): Promise<void> {
  if (process.platform !== 'win32') return Promise.resolve()
  return new Promise((r) => {
    const k = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', code], {
      windowsHide: true, stdio: 'ignore', env: { ...process.env, ...env }
    })
    k.on('exit', () => r())
    k.on('error', () => r())
  })
}
const killPlayerWindows = () => ps(KILL_PLAYER_PS, { CARTOON_PROFILE: PLAYER_DIR })
const setWindowVisible = (on: boolean) => ps(WINDOW_PS, { CARTOON_PROFILE: PLAYER_DIR, CARTOON_SHOW: on ? '5' : '0' })
const focusOrca = () => void ps(FOCUS_ORCA_PS)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 测试/脚本可用 CARTOON_PLAYER_DIR 指向独立目录
const PLAYER_DIR = process.env.CARTOON_PLAYER_DIR || join(tmpdir(), 'orca-cartoon-player')
let player = false, playing = false, paused = true, windowShown = false
let pendingIndex: number | null = null
let cdpWs: any = null, cdpSeq = 0, panelsOrca: OrcaWorkerApi | null = null
const notifyPlaying = () => { try { const p: any = panelsOrca?.panels.post('playstate', { playing }); p?.catch?.(() => {}) } catch {} }
const cdpPending = new Map<number, (v: any) => void>()
const working = new Set<string>()
let chain: Promise<void> = Promise.resolve()
export const START_DELAY_MS = 2000
export const STOP_DELAY_MS = 1500
let startTimer: ReturnType<typeof setTimeout> | null = null
let stopTimer: ReturnType<typeof setTimeout> | null = null

async function connectCdp(): Promise<void> {
  const portFile = join(PLAYER_DIR, 'profile', 'DevToolsActivePort')
  let port = 0
  for (let n = 0; n < 80 && !port; n++) {
    try { port = Number(readFileSync(portFile, 'utf8').split('\n')[0]) } catch {}
    if (!port) await sleep(50)
  }
  if (!port) throw new Error('读取 DevToolsActivePort 失败')
  let targets: any = null
  for (let n = 0; n < 100 && !targets; n++) {
    try { targets = await (await (globalThis as any).fetch(`http://127.0.0.1:${port}/json/list`)).json() }
    catch { await sleep(50) }
  }
  const page = Array.isArray(targets) ? targets.find((t: any) => t.type === 'page' && String(t.url).includes('player.html')) : null
  if (!page?.webSocketDebuggerUrl) throw new Error('未找到页面调试目标')
  const ws = new (globalThis as any).WebSocket(page.webSocketDebuggerUrl)
  await new Promise<void>((res, rej) => {
    ws.addEventListener('open', () => res())
    ws.addEventListener('error', () => rej(new Error('CDP 连接失败')))
  })
  ws.addEventListener('message', (ev: any) => {
    try {
      const m = JSON.parse(String(ev.data))
      const cb = m.id && cdpPending.get(m.id)
      if (cb) { cdpPending.delete(m.id); cb(m) }
    } catch {}
  })
  ws.addEventListener('close', () => {
    if (cdpWs !== ws) return
    cdpWs = null; player = false; playing = false; windowShown = false
    notifyPlaying()
  })
  cdpWs = ws
}

function cdpEval(expression: string): Promise<any> {
  if (!cdpWs || cdpWs.readyState !== 1) return Promise.resolve(undefined)
  const id = ++cdpSeq
  return new Promise((resolve) => {
    cdpPending.set(id, (m) => resolve(m?.result?.result?.value))
    try { cdpWs.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression } })) }
    catch { resolve(undefined); return }
    setTimeout(() => { if (cdpPending.delete(id)) resolve(undefined) }, 1000)
  })
}

async function destroyPlayer(): Promise<void> {
  if (!player) return
  player = false; playing = false; windowShown = false
  const state = await cdpEval(`(()=>{if(cur)persist(cur.currentTime);return localStorage.getItem(KEY)})()`)
  if (typeof state === 'string' && state) {
    try { writeFileSync(join(PLAYER_DIR, 'state.json'), state) } catch {}
  }
  try { cdpWs?.close() } catch {}
  cdpWs = null
  await killPlayerWindows()
  try { rmSync(join(PLAYER_DIR, 'player.html'), { force: true }) } catch {}
}

async function showPlayer(): Promise<void> {
  if (!player || playing) return
  playing = true
  notifyPlaying()
  const show = windowShown ? Promise.resolve() : setWindowVisible(true)
  windowShown = true
  await Promise.all([show, cdpEval('__setRun(true)')])
}

async function hidePlayer(): Promise<void> {
  if (!player || !playing) return
  playing = false
  notifyPlaying()
  windowShown = false
  const state = await cdpEval(`(()=>{if(cur)persist(cur.currentTime);return localStorage.getItem(KEY)})()`)
  if (typeof state === 'string' && state) {
    try { writeFileSync(join(PLAYER_DIR, 'state.json'), state) } catch {}
  }
  await Promise.all([cdpEval('__setRun(false)'), setWindowVisible(false)])
  setTimeout(focusOrca, 150)
}

let centerPos = ''
function getCenterPos(): Promise<string> {
  if (process.platform !== 'win32') return Promise.resolve('640,340')
  if (centerPos) return Promise.resolve(centerPos)
  return new Promise((resolve) => {
    const code = "Add-Type -AssemblyName System.Windows.Forms; $a=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; \"$([int](($a.Width-640)/2)),$([int](($a.Height-360)/2))\""
    const k = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', code], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    k.stdout?.on('data', (d) => { out += d })
    k.on('exit', () => { centerPos = out.trim() || '640,340'; resolve(centerPos) })
    k.on('error', () => resolve('640,340'))
  })
}

async function startPlayer(orca: OrcaWorkerApi): Promise<void> {
  if (player) return
  // shortcut: 仅支持 Windows + 系统自带 Edge，换平台或浏览器改这里
  if (process.platform !== 'win32') return orca.log('仅支持 Windows，跳过播放')
  const edge = EDGE_PATHS.find((p) => existsSync(p))
  if (!edge) return orca.log('未找到 Microsoft Edge，跳过播放')
  const folder = parseFolder(await orca.settings.get('folder'))
  if (!folder) return orca.log('媒体文件夹为空，请在 设置 → 思考你快点 中填写文件夹路径')
  const files = listMedia(folder)
  if (files.length === 0) return orca.log(`文件夹里没有可播放的音视频：${folder}`)
  const center = getCenterPos()
  await killPlayerWindows()
  mkdirSync(join(PLAYER_DIR, 'profile'), { recursive: true })
  try { rmSync(join(PLAYER_DIR, 'profile', 'DevToolsActivePort'), { force: true }) } catch {}
  const htmlPath = join(PLAYER_DIR, 'player.html')
  let savedJson = '{}'
  try { savedJson = readFileSync(join(PLAYER_DIR, 'state.json'), 'utf8') } catch {}
  if (pendingIndex !== null) {
    try { const s = JSON.parse(savedJson); s.i = pendingIndex; s.ts = Date.now(); savedJson = JSON.stringify(s) }
    catch { savedJson = JSON.stringify({ i: pendingIndex, t: {}, ts: Date.now() }) }
    pendingIndex = null
  }
  writeFileSync(htmlPath, buildPlayerHtml(files, savedJson), 'utf8')
  const child = spawn(edge, [
    `--app=${pathToFileURL(htmlPath).href}?v=${Date.now()}`, '--window-size=640,360', `--window-position=${await center}`,
    `--user-data-dir=${join(PLAYER_DIR, 'profile')}`, '--no-first-run', '--no-default-browser-check',
    '--disable-session-crashed-bubble', '--autoplay-policy=no-user-gesture-required', '--disable-sync',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion,msEdgeFirstRunExperience,Translate', '--remote-debugging-port=0', '--remote-allow-origins=*'
  ], { stdio: 'ignore', windowsHide: false })
  player = true
  windowShown = true
  const showP = setWindowVisible(true)
  // shortcut: 手动关窗或改文件夹后需重启插件才生效
  child.on('error', (err) => { orca.log(`启动 Edge 失败：${String(err)}`); player = false })
  await connectCdp().catch((err) => orca.log(`CDP 连接失败：${String(err)}`))
  for (let n = 0; n < 200; n++) {
    if (await cdpEval('!!cur')) break
    await sleep(25)
  }
  await showP
  orca.log(`开始播放文件夹：${folder}（${files.length} 个文件）`)
}

function updateBar(orca: OrcaWorkerApi): void {
  void orca.host.call('statusBar.update', {
    id: 'toggle', text: paused ? '思考你快点:停' : '思考你快点:开', icon: paused ? 'play' : 'pause',
    tone: paused ? 'warning' : 'neutral', tooltip: paused ? '点击恢复播放动画片' : '点击暂停播放动画片'
  }).catch(() => {})
}

function scheduleStart(orca: OrcaWorkerApi): void {
  if (paused || playing || startTimer || working.size === 0) return
  startTimer = setTimeout(() => {
    startTimer = null
    chain = chain.then(async () => {
      if (paused || playing || working.size === 0) return
      if (!player) await startPlayer(orca)
      if (player) await showPlayer()
    }).catch((err) => orca.log(`处理状态失败：${String(err)}`))
  }, START_DELAY_MS)
}

function toggle(orca: OrcaWorkerApi): Promise<boolean> {
  chain = chain.then(async () => {
    paused = !paused
    updateBar(orca)
    orca.panels.post('state', { paused })
    if (paused) {
      if (startTimer) { clearTimeout(startTimer); startTimer = null }
      if (stopTimer) { clearTimeout(stopTimer); stopTimer = null }
      await hidePlayer()
    } else scheduleStart(orca)
  }).catch((err) => orca.log(`处理状态失败：${String(err)}`))
  return chain.then(() => paused)
}

function togglePlay(orca: OrcaWorkerApi): Promise<boolean> {
  let on = false
  chain = chain.then(async () => {
    if (playing) {
      await hidePlayer()
    } else {
      if (!player) await startPlayer(orca)
      if (player) await showPlayer()
    }
    on = playing
  }).catch((err) => orca.log(`处理状态失败：${String(err)}`))
  return chain.then(() => on)
}

export default function activate(orca: OrcaWorkerApi): void {
  panelsOrca = orca
  orca.log('思考你快点已启动')
  updateBar(orca)
  orca.panels.handle('state', () => ({ paused }))
  orca.panels.handle('toggle', () => toggle(orca).then((p) => ({ paused: p })))
  orca.panels.handle('play', () => togglePlay(orca).then((playing) => ({ playing })))
  orca.panels.handle('list', async () => {
    const folder = parseFolder(await orca.settings.get('folder'))
    const files = listMedia(folder)
    let index = 0
    if (player) { const curI = await cdpEval('i'); if (typeof curI === 'number') index = curI }
    else if (pendingIndex !== null) index = pendingIndex
    else { try { const s = JSON.parse(readFileSync(join(PLAYER_DIR, 'state.json'), 'utf8')); if (typeof s.i === 'number') index = s.i } catch {} }
    return { items: files.map((f) => f.path.split(/[\\/]/).pop() || f.path), index: Math.max(0, Math.min(index, files.length - 1)) }
  })
  orca.panels.handle('select', async (input: any) => {
    const raw = input && typeof input === 'object' ? input.index : input
    const folder = parseFolder(await orca.settings.get('folder'))
    const files = listMedia(folder)
    if (!files.length || raw === undefined || raw === null || raw === '') return { ok: false }
    const index = Math.max(0, Math.min(Math.floor(Number(raw)), files.length - 1))
    if (!Number.isFinite(index)) return { ok: false }
    pendingIndex = index
    if (player) await cdpEval(`playIndex(${index})`)
    return { ok: true, index }
  })
  orca.commands.register('cartoon-break.toggle', () => toggle(orca).then((p) => (p ? '思考你快点：已暂停' : '思考你快点：已恢复')))
  orca.events.on('agent.status.changed', (e) => {
    chain = chain.then(async () => {
      const key = e.paneKey
      if (e.state === 'working') {
        working.add(key)
        if (stopTimer) { clearTimeout(stopTimer); stopTimer = null }
        scheduleStart(orca)
      } else {
        working.delete(key)
        if (working.size === 0) {
          if (startTimer) { clearTimeout(startTimer); startTimer = null }
          if (playing && !stopTimer) {
            stopTimer = setTimeout(() => {
              stopTimer = null
              chain = chain.then(async () => { if (working.size === 0) await hidePlayer() })
                .catch((err) => orca.log(`处理状态失败：${String(err)}`))
            }, STOP_DELAY_MS)
          }
        }
      }
    }).catch((err) => orca.log(`处理状态失败：${String(err)}`))
  })
}

export async function deactivate(): Promise<void> {
  if (startTimer) { clearTimeout(startTimer); startTimer = null }
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null }
  await chain
  await destroyPlayer()
  paused = true; working.clear(); pendingIndex = null
  player = false; playing = false; windowShown = false
}
