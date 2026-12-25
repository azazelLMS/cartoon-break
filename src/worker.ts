import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

export type MediaFile = { readonly path: string; readonly type: 'video' | 'audio' }
export type WindowInfo = { readonly hwnd: number; readonly proc: string; readonly app: string; readonly title: string; readonly hasMedia: boolean }
export type PlayTarget =
  | { readonly kind: 'folder' }
  | { readonly kind: 'window'; readonly hwnd: number; readonly proc: string; readonly app?: string; readonly title: string }

const APP_NAMES: Record<string, string> = {
  msedge: 'Edge 浏览器',
  chrome: 'Chrome 浏览器',
  firefox: 'Firefox 浏览器',
  brave: 'Brave 浏览器',
  opera: 'Opera 浏览器',
  vivaldi: 'Vivaldi 浏览器',
  arc: 'Arc 浏览器',
  potplayermini64: 'PotPlayer',
  potplayermini: 'PotPlayer',
  vlc: 'VLC 播放器',
  mpv: 'mpv 播放器',
  bilibili: '哔哩哔哩',
  douyin: '抖音',
  cloudmusic: '网易云音乐',
  qqmusic: 'QQ 音乐',
  qqlive: '腾讯视频',
  qiyi: '爱奇艺',
  qiyiclient: '爱奇艺',
  spotify: 'Spotify'
}

export function cleanWindowTitle(title: string): string {
  const cleaned = title
    .replace(/\s+和另外\s+\d+\s+个页面.*$/i, '')
    .replace(/\s+and\s+\d+\s+more\s+pages?.*$/i, '')
    .replace(/\s*[-–—]\s*(?:个人|Personal|工作|Work|访客|Guest|Profile\s+\d+)\s*[-–—]\s*Microsoft[\u200b\s]*Edge$/i, '')
    .replace(/\s*[-–—]\s*(?:Microsoft[\u200b\s]*Edge|Google Chrome|Mozilla Firefox|Brave|Opera|Vivaldi|Arc)$/i, '')
    .trim()
  return cleaned || title.trim()
}

export function friendlyAppName(proc: string, desc: string): string {
  const known = APP_NAMES[proc.toLowerCase()]
  if (known) return known
  const cleanDesc = desc.trim()
  return cleanDesc || proc
}

type PlayerState =
  | { kind: 'stopped' }
  | { kind: 'hidden'; target: 'folder'; ws: WebSocket | null }
  | { kind: 'playing'; target: 'folder'; ws: WebSocket | null }
  | { kind: 'hidden'; target: 'window'; hwnd: number; proc: string; title: string; viaKey: boolean }
  | { kind: 'playing'; target: 'window'; hwnd: number; proc: string; title: string; viaKey: boolean }

const EDGE_PATHS = [process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', process.env.ProgramFiles || 'C:\\Program Files', process.env.LOCALAPPDATA || ''].map((b) => join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
const VIDEO_EXT = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi', 'ogv', 'ts'])
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'])
const PLAYER_DIR = process.env.CARTOON_PLAYER_DIR || join(tmpdir(), 'orca-cartoon-player')
const STATE_PATH = join(PLAYER_DIR, 'state.json')
export const START_DELAY_MS = 2000
export const STOP_DELAY_MS = 1500

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
async function poll<T>(tries: number, ms: number, fn: () => T | null | Promise<T | null>): Promise<T | null> {
  for (let n = 0; n < tries; n++) { try { const v = await fn(); if (v !== null) return v } catch {} await sleep(ms) }
  return null
}

export const parseFolder = (text: unknown): string => typeof text === 'string' ? text.trim().replace(/^"(.*)"$/, '$1').trim() : ''

export function parseWindowList(raw: string): WindowInfo[] {
  const media: WindowInfo[] = [], other: WindowInfo[] = []
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    const parts = line.split('\t')
    if (parts.length < 4) continue
    let hwndRaw: string, procRaw: string, descRaw = '', hasMediaRaw: string, titleParts: string[]
    if (parts.length >= 5 && (parts[3].trim() === '0' || parts[3].trim() === '1')) {
      ;[hwndRaw, procRaw, descRaw, hasMediaRaw, ...titleParts] = parts
    } else {
      ;[hwndRaw, procRaw, hasMediaRaw, ...titleParts] = parts
    }
    const hwndTrim = hwndRaw.trim(), proc = procRaw.trim(), flag = hasMediaRaw.trim(), rawTitle = titleParts.join('\t').trim()
    if (!/^\d+$/.test(hwndTrim)) continue
    const hwnd = Number(hwndTrim)
    if (!Number.isSafeInteger(hwnd) || hwnd <= 0 || !proc || (flag !== '0' && flag !== '1') || !rawTitle || rawTitle === '思考中…') continue
    const item: WindowInfo = { hwnd, proc, app: friendlyAppName(proc, descRaw), title: cleanWindowTitle(rawTitle), hasMedia: flag === '1' }
    ;(item.hasMedia ? media : other).push(item)
  }
  return [...media, ...other]
}

export function parseTarget(input: unknown): PlayTarget | null {
  if (!isObj(input)) return null
  if (input.kind === 'folder') return { kind: 'folder' }
  if (input.kind === 'window') {
    if (typeof input.hwnd !== 'number' || !Number.isSafeInteger(input.hwnd) || input.hwnd <= 0) return null
    if (typeof input.proc !== 'string' || !input.proc.trim()) return null
    if (typeof input.title !== 'string') return null
    const app = typeof input.app === 'string' && input.app.trim() ? input.app.trim() : undefined
    return app ? { kind: 'window', hwnd: input.hwnd, proc: input.proc.trim(), app, title: input.title } : { kind: 'window', hwnd: input.hwnd, proc: input.proc.trim(), title: input.title }
  }
  return null
}

export function listMedia(folder: string): MediaFile[] {
  if (!folder || !existsSync(folder) || !statSync(folder).isDirectory()) return []
  return readdirSync(folder, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .flatMap((name): MediaFile[] => {
      const ext = extname(name).slice(1).toLowerCase()
      const type = AUDIO_EXT.has(ext) ? 'audio' : VIDEO_EXT.has(ext) ? 'video' : null
      return type ? [{ path: join(folder, name), type }] : []
    })
}

function readSaved(): { i: number; t: Record<string, number>; ts: number } {
  try {
    const p: unknown = JSON.parse(readFileSync(STATE_PATH, 'utf8'))
    if (!isObj(p)) return { i: 0, t: {}, ts: 0 }
    const t: Record<string, number> = {}
    if (isObj(p.t)) for (const [k, v] of Object.entries(p.t)) if (typeof v === 'number' && Number.isFinite(v)) t[k] = v
    return { i: typeof p.i === 'number' && Number.isFinite(p.i) ? p.i : 0, t, ts: typeof p.ts === 'number' && Number.isFinite(p.ts) ? p.ts : 0 }
  } catch { return { i: 0, t: {}, ts: 0 } }
}

export function buildPlayerHtml(files: MediaFile[], savedJson = '{}'): string {
  const esc = (s: string) => s.replace(/</g, '\\u003c')
  const json = esc(JSON.stringify(files.map((f) => ({ type: f.type, src: pathToFileURL(f.path).href }))))
  return `<!doctype html><html><head><meta charset="utf-8"><title>思考中…</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#stage,video{position:fixed;inset:0}video{width:100%;height:100%;object-fit:contain;background:#000}audio{position:fixed;left:5%;bottom:8%;width:90%}</style></head><body><div id="stage"></div><script>
const items = ${json};
const KEY='cartoon-break-state';let saved=${esc(savedJson || '{}')};try{const ls=JSON.parse(localStorage.getItem(KEY)||'null');if(ls&&ls.t&&(!saved||!saved.t||(ls.ts||0)>(saved.ts||0)))saved=ls}catch{}
let i=Math.min(Math.max(saved.i|0,0),items.length-1),cur=null,run=false;const stage=document.getElementById('stage');
const persist=t=>{saved.i=i;saved.t=saved.t||{};if(t!==undefined)saved.t[items[i].src]=t;saved.ts=Date.now();try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{}};
const playIndex=n=>{if(cur)persist(cur.currentTime);i=((n%items.length)+items.length)%items.length;show()};
function show(){persist();stage.innerHTML='';const it=items[i],el=document.createElement(it.type);el.controls=true;
const r=saved.t&&saved.t[it.src],seek=()=>{if(r>0&&(!isFinite(el.duration)||r<el.duration-0.5))el.currentTime=Math.min(r,el.duration||r)};
el.onloadedmetadata=seek;for(const ev of ['timeupdate','seeking','seeked','pause'])el.addEventListener(ev,()=>{if(el.readyState>=1)persist(el.currentTime)});
el.onended=()=>{if(saved.t)delete saved.t[it.src];cur=null;playIndex(i+1)};el.onerror=()=>setTimeout(()=>playIndex(i+1),1500);
el.src=it.src;stage.append(el);cur=el;if(el.readyState>=1)seek();if(run)el.play().catch(()=>{})}
const __setRun=on=>{run=on;if(cur)on?cur.play().catch(()=>{}):cur.pause()};
setInterval(()=>{if(cur&&!cur.paused)persist(cur.currentTime)},100);
for(const ev of ['beforeunload','pagehide','visibilitychange'])addEventListener(ev,()=>{if(cur&&(ev!=='visibilitychange'||document.hidden))persist(cur.currentTime)});
onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='n'||e.key===' '){e.preventDefault();playIndex(i+1)}else if(e.key==='ArrowLeft'||e.key==='p'){e.preventDefault();playIndex(i-1)}};
show();</script></body></html>`
}

const PS_PREFIX = "$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;\n"
// Edge respawns on launch so child.pid exits immediately; CloseMainWindow lets beforeunload save progress.
const KILL_PS = `$q={@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'"|?{$_.CommandLine -like "*$env:CP*"})};$ps=&$q;if(!$ps.Count){exit};$ps|%{$g=Get-Process -Id $_.ProcessId -EA SilentlyContinue;if($g -and $g.MainWindowHandle -ne 0){[void]$g.CloseMainWindow()}};$d=(Get-Date).AddMilliseconds(1200);while((Get-Date)-lt $d){if(!(&$q).Count){exit};Start-Sleep -Milliseconds 100};&$q|%{Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue}`
const WIN_PS = `Add-Type 'using System;using System.Runtime.InteropServices;public static class W{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool EnumWindows(E cb,IntPtr l);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int cx,int cy,uint f);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);public struct R{public int L,T,R1,B;}public delegate bool E(IntPtr h,IntPtr l);public static int Show(int[] ps,int n){int c=0;EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(Array.IndexOf(ps,(int)p)>=0){R r;GetWindowRect(h,out r);if(r.R1-r.L==640&&r.B-r.T==360){ShowWindow(h,n);ShowWindow(h,n);if(n==5)SetWindowPos(h,new IntPtr(-1),0,0,0,0,3);c++;}}return true;},IntPtr.Zero);return c;}public static void Focus(IntPtr h){keybd_event(18,0,0,UIntPtr.Zero);keybd_event(18,0,2,UIntPtr.Zero);if(IsIconic(h))ShowWindow(h,9);SetForegroundWindow(h);}}'
$d=(Get-Date).AddMilliseconds(2000);while((Get-Date)-lt $d){$ps=@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'"|?{$_.CommandLine -like "*$env:CP*" -and $_.CommandLine -notlike '*--type=*'}|%{[int]$_.ProcessId});if($ps.Count -and [W]::Show($ps,[int]$env:CS)-gt 0){break};Start-Sleep -Milliseconds 20}
if($env:CS -eq '0'){Start-Sleep -Milliseconds 100;$p=Get-Process -Name Orca -EA SilentlyContinue|?{$_.MainWindowHandle -ne 0}|select -First 1;if($p){[W]::Focus($p.MainWindowHandle)}}`
const SMTC_INIT_PS = String.raw`[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]|Out-Null
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'})[0]
$mgr=$asTask.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]).Invoke($null,@([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync())).GetAwaiter().GetResult()`
const LIST_WIN_PS = String.raw`Add-Type 'using System;using System.Text;using System.Collections.Generic;using System.Diagnostics;using System.Runtime.InteropServices;public static class LW{[DllImport("user32.dll")]public static extern bool EnumWindows(E cb,IntPtr l);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int m);[DllImport("user32.dll")]public static extern int GetWindowTextLength(IntPtr h);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("dwmapi.dll")]public static extern int DwmGetWindowAttribute(IntPtr h,int a,out int v,int s);public delegate bool E(IntPtr h,IntPtr l);public static string[] List(){var res=new List<string>();EnumWindows((h,l)=>{if(!IsWindowVisible(h))return true;if((GetWindowLong(h,-20)&0x80)!=0)return true;int cl=0;if(!IsIconic(h)&&DwmGetWindowAttribute(h,14,out cl,4)==0&&cl!=0)return true;int n=GetWindowTextLength(h);if(n<=0)return true;var sb=new StringBuilder(n+1);GetWindowText(h,sb,sb.Capacity);var t=sb.ToString().Replace("\r"," ").Replace("\n"," ").Replace("\t"," ").Trim();if(t.Length==0)return true;uint pid;GetWindowThreadProcessId(h,out pid);try{var pr=Process.GetProcessById((int)pid);var d="";try{d=(pr.MainModule.FileVersionInfo.FileDescription??"").Replace("\r"," ").Replace("\n"," ").Replace("\t"," ").Trim();}catch{}res.Add(((long)h)+"\t"+pr.ProcessName+"\t"+d+"\t"+t);}catch{}return true;},IntPtr.Zero);return res.ToArray();}}'
$skip=@('orca','textinputhost','applicationframehost','shellexperiencehost','startmenuexperiencehost','searchhost','systemsettings','explorer')
$smtc=@()
try{
` + SMTC_INIT_PS + String.raw`
foreach($s in $mgr.GetSessions()){
  $st=''
  try{$p=$asTask.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]).Invoke($null,@($s.TryGetMediaPropertiesAsync())).GetAwaiter().GetResult();if($p -and $p.Title){$st=$p.Title}}catch{}
  $smtc+=@{a=[string]$s.SourceAppUserModelId;t=$st}
}
}catch{}
$tab=[char]9
foreach($row in [LW]::List()){
  $parts=$row.Split([char[]]$tab,4);$h=$parts[0];$pn=$parts[1];$desc=$parts[2];$t=$parts[3]
  if($skip -contains $pn.ToLowerInvariant() -or $t -eq '思考中…'){continue}
  $m=0;$best=$t
  foreach($s in $smtc){if(($s.a -and $s.a.IndexOf($pn,[StringComparison]::OrdinalIgnoreCase) -ge 0) -or ($s.t -and $t.IndexOf($s.t,[StringComparison]::OrdinalIgnoreCase) -ge 0)){$m=1;if($s.t){$best=$s.t};break}}
  Write-Output "$h$tab$pn$tab$desc$tab$m$tab$best"
}`
const PICK_WIN_PS = String.raw`Add-Type 'using System;using System.Text;using System.Diagnostics;using System.Runtime.InteropServices;public static class PW{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int m);[DllImport("user32.dll")]public static extern int GetWindowTextLength(IntPtr h);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);public static string Info(IntPtr h){if(h==IntPtr.Zero)return "";int n=GetWindowTextLength(h);if(n<=0)return "";var sb=new StringBuilder(n+1);GetWindowText(h,sb,sb.Capacity);var t=sb.ToString().Replace("\r"," ").Replace("\n"," ").Replace("\t"," ").Trim();if(t.Length==0)return "";uint pid;GetWindowThreadProcessId(h,out pid);try{var pr=Process.GetProcessById((int)pid);var d="";try{d=(pr.MainModule.FileVersionInfo.FileDescription??"").Replace("\r"," ").Replace("\n"," ").Replace("\t"," ").Trim();}catch{}return ((long)h)+"\t"+pr.ProcessName+"\t"+d+"\t"+t;}catch{return "";}}public static void Focus(IntPtr h){keybd_event(18,0,0,UIntPtr.Zero);keybd_event(18,0,2,UIntPtr.Zero);if(IsIconic(h))ShowWindow(h,9);SetForegroundWindow(h);}}'
$skip=@('orca','textinputhost','applicationframehost','shellexperiencehost','startmenuexperiencehost','searchhost','systemsettings','explorer')
$tab=[char]9
$dl=(Get-Date).AddMilliseconds(8000)
while((Get-Date)-lt $dl){
  $h=[PW]::GetForegroundWindow()
  $row=[PW]::Info($h)
  if($row){
    $parts=$row.Split([char[]]$tab,4);$pn=$parts[1];$desc=$parts[2];$t=$parts[3]
    if($skip -notcontains $pn.ToLowerInvariant() -and $t -ne '思考中…'){
      $m=0;$best=$t
      try{
` + SMTC_INIT_PS + String.raw`
        foreach($s in $mgr.GetSessions()){
          $st=''
          try{$p=$asTask.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]).Invoke($null,@($s.TryGetMediaPropertiesAsync())).GetAwaiter().GetResult();if($p -and $p.Title){$st=$p.Title}}catch{}
          $aid=[string]$s.SourceAppUserModelId
          if(($aid -and $aid.IndexOf($pn,[StringComparison]::OrdinalIgnoreCase) -ge 0) -or ($st -and $t.IndexOf($st,[StringComparison]::OrdinalIgnoreCase) -ge 0)){$m=1;if($st){$best=$st};break}
        }
      }catch{}
      $orca=Get-Process -Name Orca -EA SilentlyContinue|?{$_.MainWindowHandle -ne 0}|select -First 1
      if($orca){[PW]::Focus($orca.MainWindowHandle)}
      Write-Output "$($parts[0])$tab$pn$tab$desc$tab$m$tab$best"
      exit
    }
  }
  Start-Sleep -Milliseconds 100
}`
const EXT_CTRL_PS = String.raw`Add-Type 'using System;using System.Text;using System.Runtime.InteropServices;public static class EW{[DllImport("user32.dll")]public static extern bool IsWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int m);[DllImport("user32.dll")]public static extern int GetWindowTextLength(IntPtr h);public static string Title(IntPtr h){int n=GetWindowTextLength(h);if(n<=0)return "";var sb=new StringBuilder(n+1);GetWindowText(h,sb,sb.Capacity);return sb.ToString();}public static void Focus(IntPtr h){keybd_event(18,0,0,UIntPtr.Zero);keybd_event(18,0,2,UIntPtr.Zero);if(IsIconic(h))ShowWindow(h,9);SetForegroundWindow(h);}public static void Space(){keybd_event(0x20,0,0,UIntPtr.Zero);keybd_event(0x20,0,2,UIntPtr.Zero);}}'
function FocusOrca{$p=Get-Process -Name Orca -EA SilentlyContinue|?{$_.MainWindowHandle -ne 0}|select -First 1;if($p){[EW]::Focus($p.MainWindowHandle)}}
$h=[IntPtr]::new([int64]$env:HWND)
if(![EW]::IsWindow($h)){if($env:ACTION -eq 'pause'){FocusOrca};Write-Output 'gone';exit}
$title=[EW]::Title($h)
$sess=$null;$asTask=$null
try{
` + SMTC_INIT_PS + String.raw`
$byProc=$null
foreach($s in $mgr.GetSessions()){
  $st=''
  try{$p=$asTask.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]).Invoke($null,@($s.TryGetMediaPropertiesAsync())).GetAwaiter().GetResult();if($p -and $p.Title){$st=$p.Title}}catch{}
  if($st -and $title.IndexOf($st,[StringComparison]::OrdinalIgnoreCase) -ge 0){$sess=$s;break}
  if(!$byProc -and $env:PROC -and $s.SourceAppUserModelId -and $s.SourceAppUserModelId.IndexOf($env:PROC,[StringComparison]::OrdinalIgnoreCase) -ge 0){$byProc=$s}
}
if(!$sess){$sess=$byProc}
}catch{}
if($env:ACTION -eq 'play'){
  [EW]::Focus($h)
  $ok=$false
  if($sess -and $asTask){try{$ok=[bool]$asTask.MakeGenericMethod([bool]).Invoke($null,@($sess.TryPlayAsync())).GetAwaiter().GetResult()}catch{}}
  if($ok){Write-Output 'smtc'}else{Start-Sleep -Milliseconds 120;[EW]::Space();Write-Output 'key'}
}else{
  $ok=$false
  if($sess -and $asTask){try{$ok=[bool]$asTask.MakeGenericMethod([bool]).Invoke($null,@($sess.TryPauseAsync())).GetAwaiter().GetResult()}catch{}}
  if($ok){[void][EW]::ShowWindow($h,6);Start-Sleep -Milliseconds 80;FocusOrca;Write-Output 'smtc'}
  elseif($env:FALLBACK_KEY -eq '1'){[EW]::Focus($h);Start-Sleep -Milliseconds 80;[EW]::Space();Start-Sleep -Milliseconds 80;[void][EW]::ShowWindow($h,6);Start-Sleep -Milliseconds 80;FocusOrca;Write-Output 'key'}
  else{[void][EW]::ShowWindow($h,6);Start-Sleep -Milliseconds 80;FocusOrca;Write-Output 'none'}
}`

function ps(code: string, env: Record<string, string> = {}, capture = false): Promise<string> {
  if (process.platform !== 'win32') return Promise.resolve('')
  const encoded = Buffer.from(PS_PREFIX + code, 'utf16le').toString('base64')
  return new Promise((resolve) => {
    const k = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-OutputFormat', 'Text', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['ignore', capture ? 'pipe' : 'ignore', 'ignore'], env: { ...process.env, ...env } }
    )
    const chunks: Buffer[] = []
    k.stdout?.on('data', (d: unknown) => { if (Buffer.isBuffer(d)) chunks.push(d); else if (typeof d === 'string') chunks.push(Buffer.from(d)) })
    k.on('exit', () => resolve(Buffer.concat(chunks).toString('utf8').trim())); k.on('error', () => resolve(''))
  })
}

let state: PlayerState = { kind: 'stopped' }
let currentTarget: PlayTarget = { kind: 'folder' }
let paused = true, pendingIndex: number | null = null, cdpSeq = 0, centerPos = ''
let panelsOrca: OrcaWorkerApi | null = null
let startTimer: ReturnType<typeof setTimeout> | null = null, stopTimer: ReturnType<typeof setTimeout> | null = null
let chain: Promise<void> = Promise.resolve()
const cdpPending = new Map<number, (v: unknown) => void>(), working = new Set<string>()

const run = (orca: OrcaWorkerApi, fn: () => Promise<void> | void) => (chain = chain.then(fn).catch((err) => orca.log(`处理状态失败：${String(err)}`)))
const clearTimers = () => { if (startTimer) { clearTimeout(startTimer); startTimer = null } if (stopTimer) { clearTimeout(stopTimer); stopTimer = null } }
const postPlay = () => { try { panelsOrca?.panels.post('playstate', { playing: state.kind === 'playing' }) } catch {} }
const winShow = (cs: '5' | '0') => ps(WIN_PS, { CP: PLAYER_DIR, CS: cs })
const getMedia = async (orca: OrcaWorkerApi) => listMedia(parseFolder(await orca.settings.get('folder')))

function cdpEval(expression: string): Promise<unknown> {
  const ws = state.kind !== 'stopped' && state.target === 'folder' ? state.ws : null
  if (!ws || ws.readyState !== 1) return Promise.resolve(undefined)
  const id = ++cdpSeq
  return new Promise((resolve) => {
    cdpPending.set(id, resolve)
    try { ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression } })) } catch { cdpPending.delete(id); return resolve(undefined) }
    setTimeout(() => { if (cdpPending.delete(id)) resolve(undefined) }, 1000)
  })
}

async function saveState(): Promise<void> {
  const s = await cdpEval(`(()=>{if(cur)persist(cur.currentTime);return localStorage.getItem(KEY)})()`)
  if (typeof s === 'string' && s) try { writeFileSync(STATE_PATH, s) } catch {}
}

async function closeFolderPlayer(): Promise<void> {
  if (state.kind === 'stopped' || state.target !== 'folder') return
  const { ws } = state
  await saveState()
  state = { kind: 'stopped' }
  try { ws?.close() } catch {}
  await ps(KILL_PS, { CP: PLAYER_DIR })
  try { rmSync(join(PLAYER_DIR, 'player.html'), { force: true }) } catch {}
}

async function openPlayer(orca: OrcaWorkerApi): Promise<void> {
  if (state.kind === 'playing') return
  if (currentTarget.kind === 'window') {
    if (process.platform !== 'win32') return orca.log('仅支持 Windows，跳过播放')
    if (state.kind === 'hidden' && state.target === 'folder') await closeFolderPlayer()
    const { hwnd, proc, title } = currentTarget
    const res = await ps(EXT_CTRL_PS, { HWND: String(hwnd), PROC: proc, ACTION: 'play', FALLBACK_KEY: '0' }, true)
    if (res === 'gone') {
      orca.log('目标窗口已关闭，请在右侧重新选择')
      state = { kind: 'stopped' }
      postPlay()
      return
    }
    state = { kind: 'playing', target: 'window', hwnd, proc, title, viaKey: res === 'key' }
    postPlay()
    return
  }
  if (state.kind === 'hidden' && state.target === 'folder') { state = { kind: 'playing', target: 'folder', ws: state.ws }; postPlay(); await Promise.all([winShow('5'), cdpEval('__setRun(true)')]); return }
  // shortcut: Windows + Microsoft Edge only, generalize browser launcher when supporting macOS/Linux
  if (process.platform !== 'win32') return orca.log('仅支持 Windows，跳过播放')
  const edge = EDGE_PATHS.find(existsSync)
  if (!edge) return orca.log('未找到 Microsoft Edge，跳过播放')
  const folder = parseFolder(await orca.settings.get('folder'))
  if (!folder) return orca.log('媒体文件夹为空，请在 设置 → 思考你快点 中填写文件夹路径')
  const files = listMedia(folder)
  if (!files.length) return orca.log(`文件夹里没有可播放的音视频：${folder}`)
  const posP = centerPos ? Promise.resolve(centerPos) : ps('Add-Type -AssemblyName System.Windows.Forms;$a=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea;"$([int](($a.Width-640)/2)),$([int](($a.Height-360)/2))"', {}, true).then((v) => (centerPos = v || '640,340'))
  await ps(KILL_PS, { CP: PLAYER_DIR })
  mkdirSync(join(PLAYER_DIR, 'profile'), { recursive: true })
  try { rmSync(join(PLAYER_DIR, 'profile', 'DevToolsActivePort'), { force: true }) } catch {}
  const htmlPath = join(PLAYER_DIR, 'player.html'), saved = readSaved()
  if (pendingIndex !== null) { saved.i = pendingIndex; saved.ts = Date.now(); pendingIndex = null }
  writeFileSync(htmlPath, buildPlayerHtml(files, JSON.stringify(saved)), 'utf8')
  const child = spawn(edge, [
    `--app=${pathToFileURL(htmlPath).href}?v=${Date.now()}`, '--window-size=640,360', `--window-position=${await posP}`, `--user-data-dir=${join(PLAYER_DIR, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--autoplay-policy=no-user-gesture-required', '--disable-sync',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion,msEdgeFirstRunExperience,Translate', '--remote-debugging-port=0', '--remote-allow-origins=*'
  ], { stdio: 'ignore', windowsHide: false })
  state = { kind: 'playing', target: 'folder', ws: null }; postPlay()
  const showP = winShow('5')
  child.on('error', (err) => { orca.log(`启动 Edge 失败：${String(err)}`); state = { kind: 'stopped' }; postPlay() })
  try {
    const port = await poll(80, 50, () => Number(readFileSync(join(PLAYER_DIR, 'profile', 'DevToolsActivePort'), 'utf8').split('\n')[0]) || null)
    const wsUrl = port && await poll(100, 50, async () => {
      const list: unknown = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const hit = Array.isArray(list) ? list.find((t) => isObj(t) && t.type === 'page' && typeof t.url === 'string' && t.url.includes('player.html') && typeof t.webSocketDebuggerUrl === 'string') : null
      return isObj(hit) && typeof hit.webSocketDebuggerUrl === 'string' ? hit.webSocketDebuggerUrl : null
    })
    if (!wsUrl) throw new Error('未找到页面调试目标')
    const ws = new WebSocket(wsUrl)
    await new Promise<void>((res, rej) => { ws.addEventListener('open', () => res()); ws.addEventListener('error', () => rej(new Error('CDP 连接失败'))) })
    ws.addEventListener('message', (ev) => {
      try {
        const m: unknown = typeof ev.data === 'string' ? JSON.parse(ev.data) : null
        if (!isObj(m) || typeof m.id !== 'number') return
        cdpPending.get(m.id)?.(isObj(m.result) && isObj(m.result.result) ? m.result.result.value : undefined); cdpPending.delete(m.id)
      } catch {}
    })
    ws.addEventListener('close', () => { if (state.kind !== 'stopped' && state.target === 'folder' && state.ws === ws) { state = { kind: 'stopped' }; postPlay() } })
    if (state.kind === 'stopped' || state.target !== 'folder') { try { ws.close() } catch {} } else state = { ...state, ws }
  } catch (err) { orca.log(`CDP 连接失败：${String(err)}`) }
  await poll(200, 25, async () => ((await cdpEval('!!cur')) ? true : null))
  await Promise.all([showP, cdpEval('__setRun(true)')])
  orca.log(`开始播放文件夹：${folder}（${files.length} 个文件）`)
}

async function hidePlayer(): Promise<void> {
  if (state.kind !== 'playing') return
  if (state.target === 'window') {
    const prev = state
    state = { kind: 'hidden', target: 'window', hwnd: prev.hwnd, proc: prev.proc, title: prev.title, viaKey: prev.viaKey }
    postPlay()
    const res = await ps(EXT_CTRL_PS, { HWND: String(prev.hwnd), PROC: prev.proc, ACTION: 'pause', FALLBACK_KEY: prev.viaKey ? '1' : '0' }, true)
    if (res === 'gone' && state.kind === 'hidden' && state.target === 'window' && state.hwnd === prev.hwnd) state = { kind: 'stopped' }
    return
  }
  state = { kind: 'hidden', target: 'folder', ws: state.ws }; postPlay()
  await saveState()
  await Promise.all([cdpEval('__setRun(false)'), winShow('0')])
}

const updateBar = (orca: OrcaWorkerApi) => void orca.host.call('statusBar.update', { id: 'toggle', text: paused ? '思考你快点:停' : '思考你快点:开', icon: paused ? 'play' : 'pause', tone: paused ? 'warning' : 'neutral', tooltip: paused ? '点击恢复播放动画片' : '点击暂停播放动画片' }).catch(() => {})
const scheduleStart = (orca: OrcaWorkerApi) => { if (!paused && state.kind !== 'playing' && !startTimer && working.size) startTimer = setTimeout(() => { startTimer = null; run(orca, () => !paused && working.size ? openPlayer(orca) : undefined) }, START_DELAY_MS) }
const toggle = (orca: OrcaWorkerApi) => run(orca, async () => { paused = !paused; updateBar(orca); orca.panels.post('state', { paused }); if (paused) { clearTimers(); await hidePlayer() } else scheduleStart(orca) }).then(() => paused)

export default function activate(orca: OrcaWorkerApi): void {
  panelsOrca = orca; orca.log('思考你快点已启动'); updateBar(orca)
  orca.panels.handle('state', () => ({ paused }))
  orca.panels.handle('toggle', () => toggle(orca).then((p) => ({ paused: p })))
  orca.panels.handle('play', () => run(orca, () => state.kind === 'playing' ? hidePlayer() : openPlayer(orca)).then(() => ({ playing: state.kind === 'playing' })))
  orca.panels.handle('list', async () => {
    const files = await getMedia(orca), raw = state.kind !== 'stopped' && state.target === 'folder' ? await cdpEval('i') : pendingIndex ?? readSaved().i
    return { items: files.map((f) => f.path.split(/[\\/]/).pop() || f.path), index: Math.max(0, Math.min(typeof raw === 'number' ? raw : 0, files.length - 1)) }
  })
  orca.panels.handle('select', async (input) => {
    const count = (await getMedia(orca)).length, raw = isObj(input) && 'index' in input ? input.index : input, n = raw === undefined || raw === null || raw === '' ? NaN : Number(raw)
    if (!count || !Number.isFinite(n)) return { ok: false }
    pendingIndex = Math.max(0, Math.min(Math.floor(n), count - 1))
    if (state.kind !== 'stopped' && state.target === 'folder') await cdpEval(`playIndex(${pendingIndex})`)
    return { ok: true, index: pendingIndex }
  })
  orca.panels.handle('target', () => ({ target: currentTarget }))
  orca.panels.handle('windows', async () => ({
    items: parseWindowList(await ps(LIST_WIN_PS, {}, true)),
    selected: currentTarget
  }))
  orca.panels.handle('pickWindow', async () => {
    const picked = parseWindowList(await ps(PICK_WIN_PS, {}, true))[0]
    if (!picked) return { ok: false }
    const next: PlayTarget = { kind: 'window', hwnd: picked.hwnd, proc: picked.proc, app: picked.app, title: picked.title }
    await run(orca, async () => {
      if (state.kind === 'playing') await hidePlayer()
      if (state.kind === 'hidden' && state.target === 'window') state = { kind: 'stopped' }
      currentTarget = next
      orca.panels.post('target', { target: currentTarget })
    })
    return { ok: true, window: picked, target: currentTarget }
  })
  orca.panels.handle('setTarget', (input) => {
    const next = parseTarget(input)
    if (!next) return { ok: false }
    return run(orca, async () => {
      const changed = currentTarget.kind !== next.kind || (currentTarget.kind === 'window' && next.kind === 'window' && currentTarget.hwnd !== next.hwnd)
      if (changed) {
        if (state.kind === 'playing') await hidePlayer()
        if (state.kind === 'hidden' && state.target === 'window') state = { kind: 'stopped' }
      }
      currentTarget = next
      orca.panels.post('target', { target: currentTarget })
    }).then(() => ({ ok: true, target: currentTarget }))
  })
  orca.commands.register('cartoon-break.toggle', () => toggle(orca).then((p) => (p ? '思考你快点：已暂停' : '思考你快点：已恢复')))
  orca.events.on('agent.status.changed', (e) => run(orca, () => {
    if (e.state === 'working') { working.add(e.paneKey); if (stopTimer) { clearTimeout(stopTimer); stopTimer = null } scheduleStart(orca); return }
    working.delete(e.paneKey)
    if (working.size) return
    if (startTimer) { clearTimeout(startTimer); startTimer = null }
    if (state.kind === 'playing' && !stopTimer) stopTimer = setTimeout(() => { stopTimer = null; run(orca, () => !working.size ? hidePlayer() : undefined) }, STOP_DELAY_MS)
  }))
}

export async function deactivate(): Promise<void> {
  clearTimers(); await chain
  if (state.kind !== 'stopped' && state.target === 'folder') {
    await closeFolderPlayer()
  } else if (state.kind === 'playing' && state.target === 'window') {
    await hidePlayer()
    state = { kind: 'stopped' }
  } else {
    state = { kind: 'stopped' }
  }
  currentTarget = { kind: 'folder' }
  paused = true; working.clear(); pendingIndex = null
}
