<p align="center">
  <img src="assets/icon.png" width="96" height="96" alt="思考你快点 / Cartoon Break Icon" />
</p>

<h1 align="center">思考你快点 · Cartoon Break</h1>

<p align="center">
  <strong>🤖 模型思考时 → 自动弹出悬浮小窗播放视频 / 音乐</strong><br />
  <strong>✅ 模型思考完毕 → 自动暂停关闭小窗，并把焦点切回 Orca</strong>
</p>

<p align="center">
  <strong>🤖 Auto-plays local videos/music in a floating mini window while your AI model is thinking</strong><br />
  <strong>✅ Auto-pauses, hides the window, and refocuses Orca the moment it finishes</strong>
</p>

<p align="center">
  <a href="#中文介绍">中文介绍</a> ·
  <a href="#english">English</a> ·
  <a href="#支持作者--buy-me-a-coffee">赞赏支持 / Support</a>
</p>

---

## 🎯 一眼看懂核心功能 / Core Highlight

| 时刻 / When | 插件自动做什么 / What Happens Automatically |
| --- | --- |
| **🤖 模型开始思考**（超过 2 秒） | 自动在屏幕中央弹出 `640×360` 置顶小窗，从上次进度继续播放本地视频/音乐 |
| **✅ 模型思考完毕**（超过 1.5 秒） | 自动暂停、记住精确播放进度、关闭/隐藏小窗，并自动切回 Orca 窗口 |

### 📸 实际使用截图（带重点标注）· Annotated Screenshots

#### 1. 模型思考自动播视频 · 思考完毕自动关闭
![思考你快点悬浮播放窗口与重点标注](assets/screenshot-playing.jpg)

#### 2. 核心工作流 · 右侧选集面板与状态栏一键开关
![思考你快点核心工作流、右侧控制面板与状态栏开关](assets/screenshot-controls.png)

---

<a id="中文介绍"></a>
## 🇨🇳 中文介绍

等 AI Agent 写代码、跑任务、深度思考的时候太无聊？**思考你快点（Cartoon Break）** 是一款专为 [Orca](https://onorca.dev) 打造的摸鱼伴侣插件：

- **自动联动 Agent 状态**：监听 Orca 的 `agent.status.changed` 事件。Agent 连续思考超过 **2 秒** 时自动弹出居中置顶的 `640×360` 小窗续播（短对话一闪而过不会误触发）；所有 Agent 停下超过 **1.5 秒** 后自动暂停、保存进度、隐藏小窗并把焦点切回 Orca。
- **支持多种本地音视频，按自然顺序循环**：指向一个本地文件夹即可，自动按文件名自然排序（第 1 集、第 2 集……第 10 集）循环播放，完全离线、不走网络：
  - **视频**：`MP4`、`WebM`、`MKV`、`MOV`、`M4V`、`AVI`、`OGV`、`TS`
  - **音频**：`MP3`、`WAV`、`OGG`、`M4A`、`AAC`、`FLAC`、`OPUS`
- **断点续播**：自动记住当前播放到哪一集以及精确播放进度，下次 Agent 开始思考时无缝接着看。
- **右侧面板 + 状态栏一键掌控**：
  - 右侧插件面板支持 **下拉选集**、**开启 / 关闭自动播放**（启动默认关闭，不会突然吓你一跳）和 **手动播放 / 停止**。
  - 底部状态栏显示 `思考你快点:开` / `思考你快点:停`，点击即可一键暂停或恢复；也支持命令面板执行 `思考你快点：暂停/恢复`。
- **小窗快捷键**：
  - 下一集：`→` / `N` / `Space`
  - 上一集：`←` / `P`

### 安装与使用

> **运行环境**：Windows + 系统自带 Microsoft Edge + Orca `>= 1.4.274`

1. **安装插件**
   - **方式一（推荐）**：在 Orca 中打开 **Settings → Plugins**，从社区插件库搜索 `思考你快点` 或 `cartoon-break` 并安装。
   - **方式二（CLI）**：
     ```sh
     orca plugin install azazelLMS/cartoon-break
     ```
2. **配置媒体文件夹**
   - 打开 **Settings → Plugins → 思考你快点**，在 **媒体文件夹** 中填入你存放动画片、剧集或音乐的本地文件夹路径（例如 `D:\Videos\Cartoons`）。
3. **开启自动播放**
   - 点击右侧边栏的小鱼图标打开控制面板，点击 **自动播放开启**（或直接点底部状态栏的 `思考你快点:停` 切换为 `开`）。
   - 现在给 Agent 发一个任务，等它思考超过 2 秒，小窗就会自动出现陪你摸鱼；干完活自动收起并切回 Orca！

### 权限说明

本插件使用 `trusted-worker` 模式运行，仅申请两项最小权限：
- `agent:read`：监听 Agent 是否处于思考状态
- `settings:own`：读取你在设置里填写的本地媒体文件夹路径

---

<a id="english"></a>
## 🇺🇸 English

Tired of staring at a spinner while your AI agent thinks? **Cartoon Break (`思考你快点`)** is a lightweight [Orca](https://onorca.dev) plugin that keeps you entertained during agent thinking time — and gets out of the way the second your agent is ready.

### Features

- **Smart Agent-Triggered Playback**: Listens to Orca's `agent.status.changed` event. When any agent stays `working` for more than **2 seconds**, a centered, always-on-top `640×360` floating player pops up automatically (short replies won't trigger it). Once all agents finish for **1.5 seconds**, it saves your timestamp, hides the window, and brings focus right back to Orca.
- **Local Folder Loop (Offline)**: Point it to any local folder and it plays all media files in natural filename order (`Episode 1`, `Episode 2`, ..., `Episode 10`) on loop:
  - **Video**: `MP4`, `WebM`, `MKV`, `MOV`, `M4V`, `AVI`, `OGV`, `TS`
  - **Audio**: `MP3`, `WAV`, `OGG`, `M4A`, `AAC`, `FLAC`, `OPUS`
- **Resume Where You Left Off**: Persists both the active episode and exact playback timestamp across pauses and restarts.
- **Sidebar Panel, Status Bar & Command Palette**:
  - Right sidebar panel with an **episode picker dropdown**, **auto-play toggle** (starts paused by default so it never surprises you), and **manual Play / Stop** button.
  - One-click **Status Bar toggle** (`思考你快点:开` / `思考你快点:停`) and Command Palette action (`思考你快点：暂停/恢复`).
- **Player Keyboard Shortcuts**:
  - Next file: `ArrowRight` / `N` / `Space`
  - Previous file: `ArrowLeft` / `P`

### Requirements & Installation

> **Requirements**: Windows, built-in Microsoft Edge, Orca `>= 1.4.274`

1. **Install**
   - **Marketplace**: Open **Settings → Plugins** in Orca, search for `cartoon-break` (or `思考你快点`), and install.
   - **CLI**:
     ```sh
     orca plugin install azazelLMS/cartoon-break
     ```
2. **Set Your Media Folder**
   - Go to **Settings → Plugins → 思考你快点** and set **媒体文件夹 (Media Folder)** to a local directory containing your videos or audio files (e.g. `D:\Videos\Cartoons`).
3. **Enable Auto-Play**
   - Open the fish-icon panel on the right sidebar and enable auto-play (or click the status bar item). Whenever an agent thinks for >2s, your mini player appears automatically!

### Permissions

This plugin runs as a `trusted-worker` and requests only:
- `agent:read` — subscribe to agent working/idle status changes
- `settings:own` — read your configured local media folder path

### Development

```sh
orca plugin validate .
orca plugin test .
orca plugin dev watch .
```

---

<a id="支持作者--buy-me-a-coffee"></a>
## ☕ 支持作者 / Support

如果这个小插件让你等 Agent 思考的时候开心了一点，欢迎请作者喝杯咖啡！  
If this plugin made waiting on your AI agent a little more fun, feel free to buy me a coffee!

<p align="center">
  <img src="assets/wechat-pay.jpg" width="280" alt="微信收款码 / WeChat Pay" />
</p>
