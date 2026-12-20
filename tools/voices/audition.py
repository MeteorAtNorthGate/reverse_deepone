"""Spot likely omissions with independent, offline Japanese recognition."""
import argparse
import hashlib
import json
import os
import re
import unicodedata

from catalog import collect, pronunciation
from models import LAB, MODELS

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["OPEN_JTALK_DICT_DIR"] = str(MODELS / "open_jtalk_dic_utf_8-1.11")
import av
import numpy as np
import pyopenjtalk
from faster_whisper import WhisperModel
from rapidfuzz.distance import Levenshtein


def kana(text):
    phones = pyopenjtalk.g2p(pronunciation(unicodedata.normalize("NFKC", text)), kana=True)
    return re.sub("[^ァ-ヶ]", "", phones).replace("ヲ", "オ")


def samples(path):
    resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
    with av.open(str(path)) as audio:
        frames = [out.to_ndarray() for frame in audio.decode(audio=0) for out in resampler.resample(frame)]
        frames.extend(out.to_ndarray() for out in resampler.resample(None))
    return np.concatenate(frames, axis=1).ravel()


def audit(ids, threads):
    turns, _ = collect()
    directory = LAB / "takes"
    report = LAB / "audit.json"
    scores = json.loads(report.read_bytes()) if report.exists() else {}
    model = None
    for key in ids or sorted(turns):
        path = directory / f"{key}.mp3"
        if not path.exists() and not ids:
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if scores.get(key, {}).get("sha256") == digest:
            continue
        if model is None:
            model = WhisperModel(str(MODELS / "Systran/faster-whisper-small"),
                                 device="cpu", compute_type="int8", cpu_threads=threads,
                                 local_files_only=True)
        segments, info = model.transcribe(samples(path), language="ja", beam_size=3, temperature=0,
                                          without_timestamps=True, condition_on_previous_text=False)
        transcript = "".join(s.text for s in segments)
        expected = turns[key]["ja"]
        a, b = kana(expected), kana(transcript) if transcript else ""
        distance = Levenshtein.distance(a, b)
        score = round(1 - distance / max(1, len(a), len(b)), 3)
        scores[key] = dict(sha256=digest, target=expected, heard=transcript, expectedKana=a,
                           heardKana=b, agreement=score, seconds=round(info.duration, 3),
                           rate=round(len(a)/info.duration, 2))
        print(key, score, transcript if score < .8 else "", flush=True)
        temp = report.with_suffix(".tmp")
        temp.write_text(json.dumps(scores, ensure_ascii=False, indent=2), "utf8")
        temp.replace(report)
    if scores:
        print("Audited", len(scores), "median kana agreement",
              sorted(v["agreement"] for v in scores.values())[len(scores)//2], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--threads", type=int, default=5)
    args = parser.parse_args()
    audit(args.ids, args.threads)
