# T-Echo 双语技术手册静态数据契约 (v1)

本项目采用 **纯静态资源契约（零后端 API）**：离线数据工厂 (`pipeline/`) 产出标准化 JSON、`.m4a` 音频与 `.webp` 插图到 `content/`；Web First 前端 (`web/`) 只按此契约读取静态资源，可在本地、企业内网 Nginx 或获授权的云静态服务之间无缝迁移。

## 目录结构

```text
content/
  manifest.json
  books/
    fmo_tractor/
      terms.json
      chapters/
        ch06.json
      audio/
        ch06_s01.<hash>.m4a
      images/
        ch06_cover.webp
        ch06_fig01.webp
```

## 1. `manifest.json`

```json
{
  "schema_version": 1,
  "content_version": "2026.12.28-p0",
  "voice": {
    "engine": "kokoro-82m-onnx",
    "voice_id": "af_heart",
    "lang": "en-us",
    "speed": 0.95
  },
  "books": [
    {
      "book_id": "fmo_tractor",
      "title_en": "FMO: Tractors",
      "title_zh": "FMO 拖拉机操作手册",
      "subtitle": "Fundamentals of Machine Operation · FMO-10102B",
      "terms_url": "books/fmo_tractor/terms.json",
      "chapters": [
        {
          "chapter_id": "ch06",
          "order": 6,
          "title_en": "Controls and Instruments",
          "title_zh": "操纵机构及仪表装置",
          "chapter_url": "books/fmo_tractor/chapters/ch06.json",
          "cover_image": "books/fmo_tractor/images/ch06_cover.webp",
          "page_range_en": "151-175",
          "block_count": 120,
          "word_count_en": 5400,
          "duration_ms": 2100000,
          "text_hash": "sha256:...",
          "audio_sections": [
            {
              "section_id": "ch06_s01",
              "title_en": "Introduction & Instruments",
              "title_zh": "概述与仪表装置",
              "audio_url": "books/fmo_tractor/audio/ch06_s01.a1b2c3d4.m4a",
              "size_bytes": 1234567,
              "duration_ms": 512000,
              "sha256": "..."
            }
          ]
        }
      ]
    }
  ]
}
```

## 2. `chapters/<chapter_id>.json`

每个章节由有序的 `sections` 目录索引与扁平的 `blocks` 内容块列表组成：

- `block.type`:
  - `heading`: 小节标题（`level`: 1 | 2 | 3）
  - `paragraph`: 普通段落
  - `callout`: 重要安全提示 / NOTE / IMPORTANT / Caution
  - `list`: 条目列表（`items_en`: string[], `items_zh`: string[]，同时提供合并文本与音频时间轴）
  - `figure`: 插图与图注（`fig_no`, `image_path`, `caption_en`, `caption_zh`, `labels_en?`, `labels_zh?`）
  - `quiz`: 章节测验题（`quiz_number`, `en`, `zh`）
- `block.audio`: 绑定到所属 `audio_section` 的毫秒级区间，包含逐句高亮偏移 `sentences[]`：
  ```json
  {
    "section_id": "ch06_s01",
    "start_ms": 14230,
    "end_ms": 25890,
    "sentences": [
      { "idx": 0, "text": "...", "char_start": 0, "char_end": 82, "start_ms": 14230, "end_ms": 19800 }
    ]
  }
  ```
- `block.audio.sentences[]` 的每一项可包含 `zh?: string`，表示该句的中文译文。未对齐时可省略该字段。若独立编号（如 `"1."`）的译文已并入下一句，编号项允许使用空字符串 `""`。
- `block.editorial_note`: 可选说明（例如原中文译本漏译或明显误译已在本次精校中修正，保留可追溯性）。
- `block.term_ids`: 该段落命中的专业术语 ID 列表，供前端划词/点击速查。

## 3. `terms.json`

从书末英中索引提取并精校的农机双语术语表：

```json
{
  "book_id": "fmo_tractor",
  "terms": [
    {
      "id": "term_pto",
      "en": "Power takeoff (PTO)",
      "zh": "动力输出轴（PTO）",
      "aliases": ["PTO", "power takeoff"],
      "pages": [90, 93, 165, 166, 167],
      "chapter_ids": ["ch06"],
      "note": "将发动机动力传递至农机具的输出轴，常见标准转速 540 / 1000 rpm"
    }
  ]
}
```
