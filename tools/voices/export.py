"""Package only finished recordings and their subtitles for the offline player."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

from catalog import LAB, WEB, collect


def manifest(turns, playlists):
    return {
        "home": {art: [[turns[key] for key in seq] for seq in queue] for art, queue in playlists.items()},
        "birthday": {row["unit"]: row for key, row in turns.items() if key.startswith("B")},
    }


def export(takes, target, text_only=False):
    turns, playlists = collect()
    if not text_only:
        from synthesize import fingerprint
        for key, line in turns.items():
            source = takes / (key + ".mp3")
            meta = json.loads(source.with_suffix(".json").read_bytes())
            digest = hashlib.sha256(source.read_bytes()).hexdigest()
            if meta["signature"] != fingerprint(line, meta["take"]) or meta["sha256"] != digest:
                raise ValueError(f"Stale audio: {key}")
            line.update(clip=key + ".mp3?v=" + digest[:12], ms=meta["ms"])
    target.mkdir(exist_ok=True, parents=True)
    if not text_only:
        for key in turns:
            shutil.copyfile(takes / (key + ".mp3"), target / (key + ".mp3"))
        if {p.stem for p in target.glob("*.mp3")} != set(turns):
            raise ValueError("Unexpected recordings in export directory")
    index = manifest(turns, playlists)
    if not text_only:
        from synthesize import OFFSET
        index["pitch"] = OFFSET
    (target / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), "utf8")
    print(f"Exported {len(turns)} {'subtitles' if text_only else 'recordings'} to {target}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--text-only", action="store_true", help="Generate a subtitles-only preview")
    args = parser.parse_args()
    export(LAB / "takes", WEB, args.text_only)
