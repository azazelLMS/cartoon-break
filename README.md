<p align="center">
  <img src="assets/icon.png" width="96" height="96" alt="思考你快点 / Cartoon Break Icon" />
</p>

<h1 align="center">思考你快点 · Cartoon Break</h1>

<p align="center">
  <strong>🤖 模型思考时 → 自动弹出本地小窗，或拉起任意程序 / 网页视频接着播放</strong><br />
  <strong>✅ 模型思考完毕 → 自动暂停、收起窗口，并把焦点切回 Orca</strong>
</p>

<p align="center">
  <strong>🤖 Auto-plays local videos or resumes any open browser/desktop media app while your AI model is thinking</strong><br />
  <strong>✅ Auto-pauses, hides/minimizes the window, and refocuses Orca the moment it finishes</strong>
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
| **🤖 模型开始思考**（超过 2 秒） | **本地模式**：居中弹出 `640×360` 置顶小窗续播本地视频/音乐<br />**程序/网页模式**：自动切出你选中的浏览器或播放器窗口并**接着播放**（B站 / 抖音 / YouTube / 爱奇艺 / PotPlayer / VLC / 网易云等通用） |
| **✅ 模型思考完毕**（超过 1.5 秒） | 自动暂停播放、记住进度、隐藏/最小化视频窗口，并自动把焦点切回 Orca |

### 📸 实际使用截图（带重点标注）· Annotated Screenshots

#### 1. 模型思考自动播视频 · 思考完毕自动关闭
![思考你快点悬浮播放窗口与重点标注](assets/screenshot-playing.jpg)

#### 2. 核心工作流 · 本地文件夹与程序/网页双模式（含点选窗口）与状态栏开关
![思考你快点核心工作流、双模式面板与状态栏开关](assets/screenshot-controls.png)

---

<a id="中文介绍"></a>
## 🇨🇳 中文介绍

等 AI 模型写代码、跑任务、深度思考的时候太无聊？**思考你快点（Cartoon Break）** 是一款专为 [Orca](https://onorca.dev) 打造的摸鱼伴侣插件，支持 **本地文件夹** 和 **任意外部程序 / 网页视频** 双模式：

- **自动联动模型思考状态**：监听 Orca 的 `agent.status.changed` 事件。模型连续思考超过 **2 秒** 时自动弹出/续播（短对话一闪而过不会误触发）；所有模型停下超过 **1.5 秒** 后自动暂停、收起窗口并把焦点切回 Orca。
- **模式一：本地文件夹（内置悬浮小窗）**
  - 指向任意本地文件夹即可，按文件名自然排序（第 1 集、第 2 集……第 10 集）离线循环播放，自动记住当前剧集与精确播放进度。
  - **视频**：`MP4`、`WebM`、`MKV`、`MOV`、`M4V`、`AVI`、`OGV`、`TS`
  - **音频**：`MP3`、`WAV`、`OGG`、`M4A`、`AAC`、`FLAC`、`OPUS`
  - **小窗快捷键**：下一集 `→` / `N` / `Space`；上一集 `←` / `P`
- **模式二：程序 / 网页（通用续播，免登录）**
  - 直接接管你已经打开并登录好的任意浏览器窗口（Edge、Chrome、Firefox、Brave 等，看 B站、抖音、YouTube、爱奇艺、腾讯视频、直播都行）或任意桌面播放器（PotPlayer、VLC、哔哩哔哩客户端、网易云音乐、Spotify 等）。
  - **怎么选窗口超简单**：
    1. **下拉列表两行卡片**：自动显示中文友好应用名（如 `Edge 浏览器`、`PotPlayer`）和清洗后的视频/网页标题，正在播放媒体的窗口自动置顶并标绿 `媒体` 标签。
    2. **一键「点选窗口」**：不想翻列表？点一下面板上的 **`点选窗口（点一下你要播的窗口）`**，切过去点一下你想看的视频窗口，瞬间自动锁定并切回 Orca！
  - **智能续播不反切**：优先调用 Windows 系统媒体会话（SMTC）精准执行播放/暂停（不会把你手动暂停的视频误打开），不走 SMTC 的老播放器自动回退前台 `Space` 键兼容，卸载插件时只暂停绝不强杀你的浏览器或播放器。
- **状态栏 & 命令面板一键开关**：底部状态栏显示 `思考你快点:开` / `思考你快点:停`，点击即可随时暂停/恢复；也支持命令面板 `思考你快点：暂停/恢复`（启动默认关闭，不会突然打扰）。

### 安装与使用

> **运行环境**：Windows 10/11 + Orca `>= 1.4.274`（本地小窗模式依赖系统自带 Microsoft Edge）

1. **安装插件**
   - **方式一（推荐）**：在 Orca 中打开 **Settings → Plugins**，从社区插件库搜索 `思考你快点` 或 `cartoon-break` 并安装。
   - **方式二（CLI）**：
     ```sh
     orca plugin install azazelLMS/cartoon-break
     ```
2. **选择播放源**
   - **看网页 / 第三方软件（零配置）**：点击右侧边栏小鱼图标 → 切换到 **`程序 / 网页`** → 在下拉列表选中窗口，或直接点 **`点选窗口`** 后去点一下你的视频窗口。
   - **看本地文件夹**：在 **Settings → Plugins → 思考你快点** 里填入本地媒体文件夹路径（如 `D:\Videos\Cartoons`），在右侧面板 **`本地文件夹`** 下即可选集。
3. **开启自动播放**
   - 点面板里的 **`自动播放开启`**（或点底部状态栏的 `思考你快点:停` 切换为 `开`）。模型思考 > 2 秒自动播，干完活自动停并切回 Orca！

### 权限说明

本插件使用 `trusted-worker` 模式运行，仅申请两项最小权限：
- `agent:read`：监听 Agent 是否处于思考状态
- `settings:own`：读取你在设置里填写的本地媒体文件夹路径

---

<a id="english"></a>
## 🇺🇸 English

Tired of staring at a spinner while your AI model thinks? **Cartoon Break (`思考你快点`)** is an [Orca](https://onorca.dev) plugin that automatically plays or resumes your videos during thinking time — and pauses & brings you right back to Orca when it's done.

### Features

- **Agent-Synced Auto-Play & Auto-Pause**: Listens to Orca's `agent.status.changed` event. When any agent stays `working` for > **2 seconds**, it pops up or resumes playback (short replies never trigger it). When all agents finish for > **1.5 seconds**, it pauses, hides/minimizes the video window, and refocuses Orca.
- **Mode 1 — Local Folder (Built-in 640×360 Floating Player)**:
  - Loops local media files in natural filename order (`Ep 1`, `Ep 2`, ..., `Ep 10`) offline and remembers your exact episode & timestamp.
  - **Video**: `MP4`, `WebM`, `MKV`, `MOV`, `M4V`, `AVI`, `OGV`, `TS` · **Audio**: `MP3`, `WAV`, `OGG`, `M4A`, `AAC`, `FLAC`, `OPUS`
  - **Shortcuts**: Next `ArrowRight` / `N` / `Space` · Previous `ArrowLeft` / `P`
- **Mode 2 — Any External App / Webpage (Universal Resume)**:
  - Works with your already-logged-in browser windows (Edge, Chrome, Firefox, Brave — YouTube, Bilibili, Douyin, Twitch, Netflix, etc.) and desktop media players (PotPlayer, VLC, mpv, Spotify, Bilibili Desktop, etc.).
  - **Effortless Window Picking**: Clean 2-line cards with friendly app names, cleaned page titles, and a green `媒体` badge pinning active media windows to the top — plus a 1-click **`点选窗口` (Click to Pick)** button that locks onto whichever window you click next and brings you back to Orca.
  - **Idempotent SMTC + Fallback**: Uses Windows System Media Transport Controls (`TryPlayAsync` / `TryPauseAsync`) first so it never accidentally flips playback state, with automatic `Space` fallback for legacy desktop players. Never kills your external apps on unload.
- **Sidebar Panel, Status Bar & Command Palette**: Starts paused by default; one-click toggle in the sidebar, bottom status bar (`思考你快点:开` / `停`), or Command Palette (`思考你快点：暂停/恢复`).

### Requirements & Installation

> **Requirements**: Windows 10/11, Orca `>= 1.4.274` (Local Folder floating player uses built-in Microsoft Edge)

1. **Install**
   - **Marketplace**: Open **Settings → Plugins** in Orca, search for `cartoon-break` (or `思考你快点`), and install.
   - **CLI**:
     ```sh
     orca plugin install azazelLMS/cartoon-break
     ```
2. **Pick a Source**
   - **App / Webpage (zero setup)**: Click the fish icon on the right sidebar → switch to **`程序 / 网页`** → pick a window or click **`点选窗口`** and click your video window.
   - **Local Folder**: Set **媒体文件夹 (Media Folder)** under **Settings → Plugins → 思考你快点**.
3. **Enable Auto-Play**: Click **`自动播放开启`** in the sidebar or click the status bar toggle.

### Permissions

Runs as `trusted-worker` with only two minimal capabilities:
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
