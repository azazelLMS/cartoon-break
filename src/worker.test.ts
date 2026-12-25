import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('parseFolder 去空白和引号', () => {
  assert.equal(main.parseFolder('  "D:\\动画 片" '), 'D:\\动画 片')
  assert.equal(main.parseFolder(undefined), '')
})

test('listMedia 只收音视频并按文件名自然排序', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cartoon-test-'))
  try {
    for (const name of ['第10集.mp4', '第2集.MP3', 'note.txt', '第1集.mp4', 'cover.jpg']) {
      writeFileSync(join(dir, name), '')
    }
    assert.deepEqual(
      main.listMedia(dir).map((f) => [f.type, f.path.split(/[\\/]/).pop()]),
      [
        ['video', '第1集.mp4'],
        ['audio', '第2集.MP3'],
        ['video', '第10集.mp4']
      ]
    )
    assert.deepEqual(main.listMedia(join(dir, '不存在')), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildPlayerHtml 生成 file URL 并转义', () => {
  const html = main.buildPlayerHtml([
    { path: 'D:\\<script>\\clip.mp4', type: 'video' },
    { path: 'D:\\歌.mp3', type: 'audio' }
  ])
  const match = html.match(/const items = (.*);/)
  assert.ok(match)
  const items = JSON.parse(match[1].replace(/\\u003c/g, '<'))
  assert.deepEqual(items.map((i: { type: string }) => i.type), ['video', 'audio'])
  assert.equal(items[0].src, 'file:///D:/%3Cscript%3E/clip.mp4')
  assert.equal(items[1].src, 'file:///D:/%E6%AD%8C.mp3')
  assert.equal(html.split('</script>').length, 2)
})

test('文件夹为空时只记日志，不启动播放器', async () => {
  const worker = await mountWorker(main)
  await worker.command('cartoon-break.toggle')
  await worker.emit('agent.status.changed', {
    workspaceId: null,
    paneKey: 'p1',
    state: 'working',
    receivedAt: 1
  })
  await new Promise((r) => setTimeout(r, main.START_DELAY_MS + 100))
  assert.ok(worker.logs.some((l) => l.includes('媒体文件夹为空')))
  await worker.deactivate()
})

test('短对话 working 一闪不触发，连续 working 才触发', async () => {
  const worker = await mountWorker(main)
  await worker.command('cartoon-break.toggle')
  const ev = (state: 'working' | 'done') =>
    worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p1', state, receivedAt: 1 })
  await ev('working')
  await new Promise((r) => setTimeout(r, 500))
  await ev('done')
  await new Promise((r) => setTimeout(r, main.START_DELAY_MS + 100))
  assert.ok(!worker.logs.some((l) => l.includes('媒体文件夹为空')))
  await ev('working')
  await new Promise((r) => setTimeout(r, main.START_DELAY_MS + 100))
  assert.ok(worker.logs.some((l) => l.includes('媒体文件夹为空')))
  await worker.deactivate()
})

test('自动播放默认关闭，手动开启后 working 才触发', async () => {
  const worker = await mountWorker(main)
  await worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p1', state: 'working', receivedAt: 1 })
  await new Promise((r) => setTimeout(r, main.START_DELAY_MS + 100))
  assert.ok(!worker.logs.some((l) => l.includes('媒体文件夹为空')))
  await worker.command('cartoon-break.toggle')
  await new Promise((r) => setTimeout(r, main.START_DELAY_MS + 100))
  assert.ok(worker.logs.some((l) => l.includes('媒体文件夹为空')))
  await worker.deactivate()
})

test('右侧面板的 state/toggle 请求可用', async () => {
  const worker = await mountWorker(main)
  assert.deepEqual(await worker.request('state'), { paused: true })
  assert.deepEqual(await worker.request('toggle'), { paused: false })
  assert.deepEqual(await worker.request('state'), { paused: false })
  assert.deepEqual(await worker.request('toggle'), { paused: true })
  assert.deepEqual(await worker.request('play'), { playing: false })
  assert.deepEqual(await worker.request('list'), { items: [], index: 0 })
  assert.deepEqual(await worker.request('select', { index: 0 }), { ok: false })
  await worker.deactivate()
})

test('list 返回纯文件名，select 校验边界并记住选中剧集', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cartoon-list-'))
  try {
    for (const name of ['ep10.mp4', 'ep2.mp4', 'ep1.mp3', 'readme.txt']) {
      writeFileSync(join(dir, name), '')
    }
    const worker = await mountWorker(main, { host: mockHost({ settings: { folder: dir } }) })
    const initial = (await worker.request('list')) as { items: string[]; index: number }
    assert.deepEqual(initial.items, ['ep1.mp3', 'ep2.mp4', 'ep10.mp4'])
    assert.ok(initial.index >= 0 && initial.index < 3)
    assert.deepEqual(await worker.request('select', { index: 99 }), { ok: true, index: 2 })
    assert.deepEqual(await worker.request('list'), {
      items: ['ep1.mp3', 'ep2.mp4', 'ep10.mp4'],
      index: 2
    })
    assert.deepEqual(await worker.request('select', { index: -5 }), { ok: true, index: 0 })
    assert.deepEqual(await worker.request('list'), {
      items: ['ep1.mp3', 'ep2.mp4', 'ep10.mp4'],
      index: 0
    })
    assert.deepEqual(await worker.request('select', { index: '' }), { ok: false })
    assert.deepEqual(await worker.request('select', { index: 'abc' }), { ok: false })
    assert.deepEqual(await worker.request('select', {}), { ok: false })
    await worker.deactivate()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('parseWindowList 按 hasMedia 排序、美化应用名与标题并过滤无效行', () => {
  const raw = [
    '',
    '  ',
    '100\tnotepad\t记事本\t0\t笔记.txt',
    '200\tmsedge\tMicrosoft Edge\t1\t抖音-记录美好生活 和另外 2 个页面 - 个人 - Microsoft\u200b Edge',
    '300\tmsedge\tMicrosoft Edge\t0\t思考中…',
    '400\tPotPlayerMini64\tPotPlayer\t1\t第01集\t带制表符',
    '500\tchrome\tGoogle Chrome\t0\t文档页面 - Google Chrome',
    'bad\tproc\tdesc\t1\t标题',
    '0\tproc\tdesc\t1\t标题',
    '-5\tproc\tdesc\t1\t标题',
    '600\t\tdesc\t1\t无进程名',
    '700\tproc\tdesc\t2\t无效标志',
    '800\tproc\tdesc\t1\t   ',
    '900\tmissing-cols\t1'
  ].join('\r\n')
  assert.deepEqual(main.parseWindowList(raw), [
    { hwnd: 200, proc: 'msedge', app: 'Edge 浏览器', title: '抖音-记录美好生活', hasMedia: true },
    { hwnd: 400, proc: 'PotPlayerMini64', app: 'PotPlayer', title: '第01集\t带制表符', hasMedia: true },
    { hwnd: 100, proc: 'notepad', app: '记事本', title: '笔记.txt', hasMedia: false },
    { hwnd: 500, proc: 'chrome', app: 'Chrome 浏览器', title: '文档页面', hasMedia: false }
  ])
})

test('parseTarget 校验 folder 与 window 目标并拒绝非法输入', () => {
  assert.deepEqual(main.parseTarget({ kind: 'folder' }), { kind: 'folder' })
  assert.deepEqual(
    main.parseTarget({ kind: 'window', hwnd: 12345, proc: ' msedge ', title: '测试视频' }),
    { kind: 'window', hwnd: 12345, proc: 'msedge', title: '测试视频' }
  )
  assert.deepEqual(
    main.parseTarget({ kind: 'window', hwnd: 1, proc: 'vlc', title: '' }),
    { kind: 'window', hwnd: 1, proc: 'vlc', title: '' }
  )
  for (const bad of [
    null,
    undefined,
    'folder',
    {},
    { kind: 'unknown' },
    { kind: 'window', hwnd: 0, proc: 'msedge', title: 'x' },
    { kind: 'window', hwnd: -10, proc: 'msedge', title: 'x' },
    { kind: 'window', hwnd: 1.5, proc: 'msedge', title: 'x' },
    { kind: 'window', hwnd: Infinity, proc: 'msedge', title: 'x' },
    { kind: 'window', hwnd: '123', proc: 'msedge', title: 'x' },
    { kind: 'window', hwnd: 10, proc: '', title: 'x' },
    { kind: 'window', hwnd: 10, proc: '   ', title: 'x' },
    { kind: 'window', hwnd: 10, proc: 'msedge', title: 123 }
  ]) {
    assert.equal(main.parseTarget(bad), null)
  }
})

test('setTarget 校验输入、更新目标，且不存在窗口播放时报错不挂起', async () => {
  const worker = await mountWorker(main)
  assert.deepEqual(await worker.request('setTarget', null), { ok: false })
  assert.deepEqual(await worker.request('setTarget', { kind: 'window', hwnd: 0, proc: 'a', title: 'b' }), { ok: false })

  const winTarget = { kind: 'window', hwnd: 999999999, proc: 'fake', title: '已关闭窗口' }
  assert.deepEqual(await worker.request('setTarget', winTarget), { ok: true, target: winTarget })

  const winRes: unknown = await worker.request('windows')
  assert.ok(typeof winRes === 'object' && winRes !== null && 'items' in winRes && 'selected' in winRes)
  assert.ok(Array.isArray(winRes.items))
  assert.deepEqual(winRes.selected, winTarget)

  assert.deepEqual(await worker.request('play'), { playing: false })
  if (process.platform === 'win32') {
    assert.ok(worker.logs.some((l) => l.includes('目标窗口已关闭，请在右侧重新选择')))
  }

  assert.deepEqual(await worker.request('setTarget', { kind: 'folder' }), { ok: true, target: { kind: 'folder' } })
  assert.deepEqual(await worker.request('state'), { paused: true })
  await worker.deactivate()
})
