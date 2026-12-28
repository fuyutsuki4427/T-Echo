# T-Echo

**T-Echo** 是一个面向 iOS / Android 双端的 **Web First 双语技术手册听读 PWA 应用**与离线内容加工管线（当前首期内容为 John Deere *FMO: Fundamentals of Machine Operation — Tractors* 第 6 章《操纵机构及仪表装置》）。

## 核心特性

- **纯静态零后端架构**：离线内容工厂产出标准静态 JSON + `.m4a`（48kbps AAC-LC `+faststart`）+ `.webp` 插图，前端按统一契约加载，可零改动托管于本地、企业内网 Nginx 或静态对象存储。
- **Web First 双端听读体验（iOS Safari + Android Chrome）**：
  - 原生 `<audio>` + `HTTP 206 Partial Content` 分段拉取 + Media Session API 锁屏与耳机播控；
  - 逐句毫秒级高亮自动跟随、点句即播、单段循环复读、`0.75x–2.0x` 倍速不变调；
  - **双语 / 遮罩 / 纯英** 三种学习模式（遮罩模式支持点段偷看译文练听力）；
  - 可缩放高清插图灯箱、部件编号对照表、693 条农机双语术语库与本地生词本收藏、浅色/深色主题；
  - Service Worker 一键章节离线缓存（支持离线 Range 切片，保证 iOS 离线拖动进度条可用）。
- **高质量离线内容管线（`pipeline/`）**：
  - A3 双页拆切、PDF 变换矩阵自动正位插图导出、中文参考稿精校与勘误标记；
  - 严格分离“展示文本”与“TTS 规范化朗读文本”（自动处理 `PTO / rpm / kPa / LP-Gas / Fig.` 等工程术语读音）；
  - 本地 CPU 运行 `Kokoro-82M (ONNX)` 逐句缓存合成与毫秒级时间戳自动对齐。

## 目录结构

```text
T-Echo/
├── pipeline/                 # Python 离线内容加工与 Kokoro TTS 合成管线
│   ├── schema.md             # 静态资源契约说明
│   ├── config.py             # 路径与章节配置
│   ├── split_pages.py        # A3 双页中缝拆切与去黑边
│   ├── extract_zh.py         # 中文参考提取、插图正位 WebP 导出与书末术语抽取
│   ├── assemble_chapter.py   # 分片合章、小节划分与术语自动挂载
│   ├── tts_normalize.py      # 农机工程英文 TTS 文本规范化
│   └── tts_build.py          # Kokoro-82M 逐句缓存合成、ffmpeg 封包 .m4a 与时间轴生成
├── content/                  # 标准化静态资源包（可直接部署）
│   ├── manifest.json
│   └── books/fmo_tractor/    # 章节 JSON、术语库、.m4a 音频与 .webp 插图
├── web/                      # React + Vite + TypeScript + Tailwind v4 PWA 前端
└── kokoro_demo/              # 本地 Kokoro 试音脚本（模型权重与虚拟环境已 gitignore）
```

## 快速启动（前端预览）

环境要求：Node.js 20+、`pnpm`。

```bash
cd web
pnpm install
pnpm dev      # 开发模式（监听 0.0.0.0:5173，手机连同一 Wi-Fi 可直接访问）
# 或生产构建与预览：
pnpm build
pnpm preview  # 监听 0.0.0.0:4173，内置 HTTP Range (206) 支持
```

## 本地内容管线说明

原始 PDF 手册和 `Kokoro-82M` 模型权重（`kokoro-v1.0.onnx`、`voices-v1.0.bin`）体积较大，未提交至仓库。如需本地重跑语音合成，将模型放置于 `kokoro_demo/models/` 后执行：

```bash
kokoro_demo/.venv/Scripts/python.exe pipeline/tts_build.py --chapter ch06 --voice af_heart --speed 0.95 --bitrate 48k
```
