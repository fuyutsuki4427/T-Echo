# T-Echo

**T-Echo** 是一个面向 iOS / Android 双端的 **Web First 双语技术手册听读 PWA 应用**与离线内容加工管线（当前首期适配 John Deere *FMO: Fundamentals of Machine Operation — Tractors* 第 6 章《操纵机构及仪表装置》）。

## 核心特性

- **代码与内容分离的静态架构**：离线内容工厂产出标准静态 JSON + `.m4a`（48kbps AAC-LC `+faststart`）+ `.webp` 插图，前端通过 `/content/` 契约加载。**本仓库仅保留代码**，`content/` 媒体与图文内容不纳入 Git，本地由管线生成，生产环境由 Nginx 只读挂载并提供可选口令门禁（`LoginGate` + `auth_request`）。
- **Web First 双端听读体验（iOS Safari + Android Chrome）**：
  - 原生 `<audio>` + `HTTP 206 Partial Content` 分段拉取 + Media Session API 锁屏与耳机播控；
  - 逐句毫秒级高亮自动跟随、点句即播、单段循环复读；
  - **双语对照布局切换 & 逐句精听跟读**：在右上角「阅读设置」抽屉中可随时切换 **按段对照**（默认，整段英文配整段中文）与 **逐句对照**（按语音分句，一句英文紧跟一句中文），并统一管理译文模式、正文字号（小/标准/大）、浅色/深色主题、句级自动跟随与跟读停顿节奏；底栏支持 **单句循环 / 单段循环 / 停顿跟读（Shadowing）**、**重听本句**、上一句/下一句、移动端自动续播拦截恢复提示，以及遮罩模式下的**逐句独立点开/收起译文**；
  - **轻量语速调节面板**：`0.6x–1.25x` 精听区间，支持 `0.7x / 0.8x / 0.9x / 1.0x / 1.2x` 一键直选、`±0.05x` 滑块微调与一键恢复原速（全程保持音高不变调）；
  - **行内术语虚线下划线 + 全文双击/长按查词与短语整组识别**：点击正文中带虚线的专业术语直接查看双语释义与发音；双击或长按（可在「阅读设置」自由切换触发方式及自动朗读）任意英文单词或短语即可零延迟查释义与 Kokoro 离线发音，连续短语与分离式短语动词（如 `shut the engine off`）默认整组高亮不强行拆开（并支持一键切换单查单词），查到的术语、短语与普通单词均可一键收藏进生词本；
  - **多章节切换 & Service Worker 离线缓存（`v5`）**：前端支持按 `(book_id, chapter_id)` 动态切章与本地记忆；目录抽屉展示已缓存资源数与同步时间，自动识别译文/音频哈希更新并清理旧缓存残留（更新单章不影响其他已缓存章节）；音频支持离线 `206` Range 切片，`/content/*.json` 在线优先、断网或 `5xx` 时降级离线缓存（不吞掉 `401/403` 鉴权响应）。
- **高质量离线内容管线（`pipeline/`）**：
  - 支持多书/多章配置（`BOOKS`）与确定性 `manifest.json` 聚合（`manifest_utils.py`），按书/章更新元数据与文本哈希，避免单章构建互相覆盖；
  - A3 双页拆切、PDF 变换矩阵自动正位插图导出、连续分片完整性校验、中文参考稿精校与勘误标记；
  - 严格分离“展示文本”与“TTS 规范化朗读文本”（自动处理 `PTO / rpm / kPa / LP-Gas / Fig.`、角度与分数读音及引号断句）；
  - 本地 CPU 运行 `Kokoro-82M (ONNX)` 带模型指纹的逐句缓存合成、毫秒级时间戳自动对齐、先写新包后清理旧音频的安全发布顺序，以及全书术语语音拼图生成；
  - 句级中英译文自动对齐工具（`align_sentences.py`，支持结构化原文指纹校验、未使用覆盖/空译文门禁与 `manifest.json` 哈希同步），重跑 `tts_build.py` 时自动保留已精校的 `sentences[].zh`。

## 目录结构

```text
T-Echo/
├── pipeline/                          # Python 离线内容加工与 Kokoro TTS 合成管线
│   ├── schema.md                      # 静态资源契约说明
│   ├── config.py                      # 多书/多章配置（BOOKS）与路径约定
│   ├── manifest_utils.py              # 确定性 manifest 聚合、按书/章哈希更新与模型指纹
│   ├── split_pages.py                 # A3 双页中缝拆切与去黑边
│   ├── extract_zh.py                  # 中文参考提取、插图正位 WebP 导出与书末术语抽取
│   ├── assemble_chapter.py            # 多章通用合章、分片连续性校验、小节校验与术语挂载
│   ├── tts_normalize.py               # 农机工程英文 TTS 文本规范化与精确偏移断句
│   ├── tts_build.py                   # Kokoro-82M 逐句缓存合成、ffmpeg 封包 .m4a 与安全发布
│   ├── align_sentences.py             # 句级中英译文自动对齐、覆盖表原文校验与门禁检查
│   ├── build_term_audio.py            # 术语库单词语音拼图合成与时间戳写入
│   └── tests/                         # Python 管线单元测试（对齐、规范化、多章发布）
├── web/                               # React 19 + Vite 6 + TypeScript + Tailwind v4 PWA 前端
│   ├── public/                        # PWA 清单、图标与 Service Worker (sw.js)
│   └── src/
│       ├── components/                # 顶栏、正文卡片、音频底栏、阅读设置/目录/术语抽屉、术语浮窗、登录门禁等
│       ├── hooks/                     # 音频播放状态机、术语单词朗读 Hook
│       └── lib/                       # 逐句配对、术语匹配、语速控制与本地持久化/离线缓存
└── kokoro_demo/                       # 本地 Kokoro 试音脚本（模型权重与虚拟环境已 gitignore）
```

> 说明：项目根目录下的 `content/`（包含 `manifest.json`、章节 JSON、`.m4a` 音频与 `.webp` 插图）与 `pipeline/work/`（含中间分片及本地句级覆盖表）已加入 `.gitignore`，仅在本地构建或部署服务器时独立准备，不提交至 Git 仓库。

## 快速启动（前端预览）

环境要求：Node.js 20+、`pnpm`。启动前需确保仓库根目录下存在本地 `content/` 资源包（Vite 开发与预览服务器会自动将其挂载至 `/content/` 并提供 `HTTP 206` Range 支持）。

```bash
cd web
pnpm install
pnpm dev      # 开发模式（监听 0.0.0.0:5173，手机连同一 Wi-Fi 可直接访问）
# 或生产构建与预览：
pnpm build
pnpm preview  # 监听 0.0.0.0:4173，内置 HTTP Range (206) 支持
```

## 本地内容管线与测试

原始 PDF 手册和 `Kokoro-82M` 模型权重（`kokoro-v1.0.onnx`、`voices-v1.0.bin`）未提交至仓库。

### 语音合成与句级对齐

将模型放置于 `kokoro_demo/models/` 后，可按需运行：

```bash
# 1. 合成章节音频与毫秒级句时间轴（重建时自动保留已有 sentences[].zh）
kokoro_demo/.venv/Scripts/python.exe pipeline/tts_build.py --chapter ch06 --voice af_heart --speed 0.95 --bitrate 48k

# 2. 合成术语库单词发音拼图并写入 terms.json 时间戳
kokoro_demo/.venv/Scripts/python.exe pipeline/build_term_audio.py

# 3. 抽取全书离线词典/短语区间并合成 Kokoro 词汇语音拼图（自动写入 manifest.json vocab_url）
kokoro_demo/.venv/Scripts/python.exe pipeline/build_vocab.py --book fmo_tractor --check-coverage

# 4. 句级中英译文对齐（无需重跑音频；支持 --dry-run / --check 预检与 --overrides 人工覆盖表）
python pipeline/align_sentences.py --chapter ch06 --overrides pipeline/work/ch06_sentence_zh_overrides.json --update-manifest
```

### 单元测试与构建检查

```bash
# Python 管线单元测试
python -m unittest discover -s pipeline/tests -v

# 前端 TypeScript 类型检查与生产构建
cd web && pnpm build
```
