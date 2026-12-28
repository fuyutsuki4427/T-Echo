import os
import re
import subprocess
import time
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "models", "kokoro-v1.0.onnx")
VOICES_PATH = os.path.join(BASE_DIR, "models", "voices-v1.0.bin")
OUT_DIR = os.path.join(BASE_DIR, "samples")
os.makedirs(OUT_DIR, exist_ok=True)

# 真实取自 FMO-Tractor(1).pdf 第 1 章 (p.2) 与第 6 章 (p.154-155) 的原文展示文本
PARAGRAPHS = [
    (
        "ch01_intro",
        "Today's high performance tractors are products of an evolutionary process occurring over the past 80 years or so. "
        "Many machinery historians consider the beginning to have occurred in 1892, when John Froelich mounted a gasoline engine "
        "on a steam traction engine chassis and added a drive arrangement of his own manufacture. "
        "Although crude by today's standards, the Froelich tractor, powered by a single cylinder 20-hp (15 kW) engine, "
        "had the basic elements of an agricultural tractor.",
    ),
    (
        "ch06_oil_and_tach",
        "The oil pressure gauge shows the pressure of the oil being pumped through the engine. "
        "It does not register the amount of oil in the engine crankcase. "
        "If at any time during operation the oil pressure falls below the accepted range, STOP THE ENGINE IMMEDIATELY. "
        "Continuing to run the engine with low oil pressure can cause serious damage, or even ruin it. "
        "The tachometer indicates engine speed in revolutions per minute (rpm). "
        "For instance, if the tachometer registers 20, the engine is running at 2000 rpm. "
        "Most tachometers have a special mark for use with the PTO. "
        "This line indicates the engine speed needed to produce the correct PTO speed, 540 or 1000 rpm.",
    ),
]


def normalize_for_tts(text: str) -> str:
    """将技术手册展示文本规范化为适合英文 TTS 朗读的文本（不修改原展示文本）。"""
    t = text
    # 常见工程单位展开
    t = re.sub(r"(\d+)\s*-\s*hp\b", r"\1 horsepower", t, flags=re.I)
    t = re.sub(r"(\d+)\s*hp\b", r"\1 horsepower", t, flags=re.I)
    t = re.sub(r"\(\s*(\d+(?:\.\d+)?)\s*kW\s*\)", r", or \1 kilowatts,", t, flags=re.I)
    t = re.sub(r"(\d+(?:\.\d+)?)\s*kW\b", r"\1 kilowatts", t, flags=re.I)
    # 全大写警告句转正常句首大写，避免误判为字母拼读
    t = t.replace("STOP THE ENGINE IMMEDIATELY", "Stop the engine immediately")
    # 常见四位年份（1800-1999）按英语习惯拆成“十八/十九 + 后两位”读法
    t = re.sub(r"\bin 1892\b", "in eighteen ninety-two", t)
    # 括号内 (rpm) 补自然逗号停顿，统一读音
    t = re.sub(r"\(\s*rpm\s*\)", ", R P M,", t, flags=re.I)
    t = re.sub(r"\brpm\b", "R P M", t, flags=re.I)
    # 明确拼读缩写 PTO
    t = re.sub(r"\bPTO\b", "P T O", t)
    # 清理多余空格与逗号
    t = re.sub(r"\s+,", ",", t)
    t = re.sub(r",\.", ".", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    return t


def main():
    t_load0 = time.perf_counter()
    kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
    t_load = time.perf_counter() - t_load0
    print(f"Model loaded in {t_load:.2f}s | Available voices: {len(kokoro.get_voices())}")

    # 精选 3 个社区高口碑讲解音色：美式男声、美式女声、英式女声
    test_voices = [
        ("am_michael", "en-us", 0.95, "美式沉稳男声"),
        ("af_heart", "en-us", 0.95, "美式自然女声"),
        ("bf_emma", "en-gb", 0.95, "英式清晰女声"),
    ]

    full_tts_parts = [normalize_for_tts(p[1]) for p in PARAGRAPHS]
    print("\n--- TTS Normalized Text ---")
    for (pid, _), nt in zip(PARAGRAPHS, full_tts_parts):
        print(f"[{pid}] {nt}\n")

    for voice, lang, speed, desc in test_voices:
        t0 = time.perf_counter()
        chunks = []
        sr = 24000
        for idx, nt in enumerate(full_tts_parts):
            samples, sr = kokoro.create(nt, voice=voice, speed=speed, lang=lang)
            chunks.append(samples)
            if idx < len(full_tts_parts) - 1:
                # 段落间插入 0.6 秒自然停顿
                chunks.append(np.zeros(int(sr * 0.6), dtype=np.float32))
        audio = np.concatenate(chunks)
        elapsed = time.perf_counter() - t0
        dur = len(audio) / sr
        rtf_speed = dur / elapsed if elapsed > 0 else 0

        wav_path = os.path.join(OUT_DIR, f"fmo_sample_{voice}.wav")
        m4a_path = os.path.join(OUT_DIR, f"fmo_sample_{voice}_48k.m4a")
        sf.write(wav_path, audio, sr)

        # 用 ffmpeg 转一份 48kbps AAC-LC (.m4a)，方便顺手对比移动端压缩音质
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-c:a", "aac", "-b:a", "48k", "-ac", "1", m4a_path],
            check=True,
        )
        wav_kb = os.path.getsize(wav_path) / 1024
        m4a_kb = os.path.getsize(m4a_path) / 1024
        print(
            f"[OK] {voice:11s} ({desc}) | 时长 {dur:.1f}s | 推理耗时 {elapsed:.2f}s ({rtf_speed:.1f}x 实时) "
            f"| WAV {wav_kb:.0f} KB -> M4A(48k) {m4a_kb:.0f} KB"
        )


if __name__ == "__main__":
    main()
