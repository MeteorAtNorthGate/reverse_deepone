"""Create optional listening copies with subtitles outside the player."""
import json
import numpy as np
import soundfile as sf

from catalog import LAB, WEB


def timestamp(ms):
    minutes, seconds = divmod(ms // 1000, 60)
    return f"{minutes//60:02}:{minutes%60:02}:{seconds:02},{ms%1000:03}"


def assemble(name, segments):
    rate = 44100
    audio, captions, ms = [], [], 0
    for row, gap in segments:
        clip = row["clip"].split("?")[0]
        assert clip == row["id"] + ".mp3"
        samples, sr = sf.read(row.get("folder", WEB) / clip)
        assert sr == rate and samples.ndim == 1
        audio.append(np.zeros(round(gap * rate / 1000)))
        audio.append(samples)
        ms += gap
        end = ms + round(len(samples) * 1000 / rate)
        captions.append(f"{len(captions)+1}\n{timestamp(ms)} --> {timestamp(end)}\n{row['zh']}\n{row['ja']}\n")
        ms = end
    track = np.concatenate(audio)
    track *= min(1, .91 / np.max(np.abs(track)))
    out = LAB / (name + ".mp3")
    sf.write(out, track, rate, compression_level=.18)
    check, sr = sf.read(out)
    assert sr == rate and abs(len(check)-len(track)) < 1153 and np.max(np.abs(check)) < 1
    out.with_suffix(".srt").write_text("\n".join(captions), encoding="utf-8-sig")
    print(name, len(captions), "clips,", timestamp(ms))


def pitch_comparison(rows):
    previous = LAB / "before-offset" / "takes"
    keys = (("C001-1", "亚纱花"), ("C006-2", "伊莉娜"))
    if not all((previous / (k+".mp3")).is_file() for k, _ in keys):
        return
    parts = []
    for key, speaker in keys:
        row = rows[key]
        for folder, label in ((previous, "原版"), (WEB, "新版　+1.5 半音")):
            caption = f"【{speaker} · {label}】{row['zh']}"
            parts.append(({**row, "folder":folder, "zh":caption},
                          100 if not parts else 550 if folder == WEB else 1100))
    assemble("pitch-comparison", parts)


def reaction_sample():
    folder = WEB.parent / "reactions"
    if not (folder / "index.json").is_file():
        return
    bank = json.loads((folder / "index.json").read_bytes())
    sequence = [("1014","hey","诺恩"), ("1001","startle","亚纱花"), ("1002","wait","布丽吉特"),
                ("1009","impossible","伊莉娜"), ("1004","danger","达娜"), ("1007","move","吉泽尔"),
                ("1042","okay","想花"), ("1003","thanks","卡蒂亚"), ("1014","laugh","诺恩")]
    parts = []
    for unit, cue, name in sequence:
        row = bank[unit][cue]
        parts.append(({**row, "id":f"R{unit}-{cue}", "folder":folder,
                       "zh":name+"　"+row["zh"]}, 100 if not parts else 460))
    assemble("quest-sample", parts)


if __name__ == "__main__":
    index = json.loads((WEB / "index.json").read_bytes())
    rows = {r["id"]: r for q in index["home"].values() for seq in q for r in seq}
    assemble("sample", [(rows["C001-1"], 100), (rows["C120-3a"], 800),
                        (rows["C120-3b"], 210), (index["birthday"]["1001"], 950)])
    assemble("birthday", [(row, 100 if i == 0 else 700)
                          for i, row in enumerate(index["birthday"].values())])
    pitch_comparison(rows)
    reaction_sample()
