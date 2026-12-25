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
