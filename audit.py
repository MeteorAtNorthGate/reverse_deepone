"""Read-only asset inventory, exact resource matching and route verification."""
import argparse
from collections import Counter
from csv import writer
import json
import os
from pathlib import Path

from library import Library, AUDIO, interpret
from server import ASSETS, APP


def routes(script, media):
    pending = [()]
    while pending:
        answers = pending.pop()
        reading = interpret(script, answers, media)
        frames = reading["frames"]
        if not frames:
            raise ValueError("empty episode")
        if reading["waiting"]:
            for i in range(len(frames[-1]["options"]), 0, -1):
                pending.append(answers + (i,))
        else:
            yield answers, frames


def label(path):
    parts = path.parts
    if parts[:2] == ("adv", "voice"):
        return "voice"
    if parts[0] == "adv":
        suffix = "_ja" if parts[1] != "text" else ""
        name = parts[2] if len(parts)>3 else "other"
        if any(p.startswith("adult") for p in parts):
            name += "_adult"
        return name + suffix
    if parts[0] == "character":
        return "character_" + parts[-2]
    return parts[0]


def audit(base, directory, verify):
    directory.mkdir(parents=True, exist_ok=True)
    library = Library(base)
    library.build_catalog()
    indexed = {e.path.relative_to(library.root).as_posix() for e in library.scripts.values()}
    media = library.media
    sizes, kinds, groups = Counter(), Counter(), Counter()
    audio = Counter()
    totals = Counter()
    damaged = []
    with (directory / "files.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        out = writer(handle)
        out.writerow(["相对路径", "分类", "格式", "字节", "离线版用途"])
        for folder, dirs, files in os.walk(library.root):
            dirs.sort()
            for file in sorted(files):
                p = Path(folder, file)
                rel = p.relative_to(library.root)
                ext, group, size = p.suffix.lower() or "(none)", label(rel), p.stat().st_size
                kinds[ext] += 1
                groups[group] += 1
                sizes[ext] += size
                k = rel.as_posix()
                out.writerow([k, group, ext, size, "阅读" if k in indexed else "媒体" if k in media else "仅登记"])
    with (directory / "stories.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        out = writer(handle)
        out.writerow(["脚本索引", "相对路径", "常见人物", "首句", "选项数", "语音引用", "匹配语音", "检查路径", "最少对白", "最多对白"])
        for card in library.cards:
            entry = library.scripts[card["id"]]
            text = entry.read()
            if "\ufffd" in text:
                damaged.extend([f"{entry.key} line {i}" for i, line in
                                enumerate(text.splitlines(),1) if "\ufffd" in line])
            refs = AUDIO.findall(text)
            hits = sum(ref in media for ref in refs)
            audio[entry.category] += len(refs)
            totals["voice_matches"] += hits
            lengths = []
            if verify:
                for answers, frames in routes(text, media):
                    lengths.append(sum("text" in f for f in frames))
                    totals["paths"] += 1
                    if frames[-1].get("options"):
                        totals["end_on_choice"] += 1
                    if not lengths[-1]:
                        print("No dialogue on path", entry.key, answers)
                        totals["empty_paths"] += 1
                    if len(lengths)==1:
                        totals["first_path_lines"] += lengths[0]
                        totals["first_path_choices"] += len(answers)
            title = card["title"]
            if title.startswith(("=", "-", "+", "@")):
                title = "'" + title
            out.writerow([entry.key, entry.path.relative_to(library.root).as_posix(), " | ".join(card["names"]),
                          title, card["choices"], len(refs), hits, len(lengths),
                          min(lengths, default=""), max(lengths, default="")])
    result = {"files": sum(kinds.values()), "bytes": sum(sizes.values()), "formats": kinds,
              "bytes_by_format": sizes, "groups": groups, "episodes": len(library.cards),
              "chapters":len(library.chapters),"stages": sum(map(len,library.chapters.values())),
              "categories": Counter(c["category"] for c in library.cards),
              "voice_references":audio,"checks":totals, "media":len(media),
              "replacement_characters":damaged}
    summary = json.dumps(result, ensure_ascii=False, indent=2)
    (directory / "summary.json").write_text(summary+"\n", encoding="utf-8")
    print(summary)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--resources", type=Path, default=ASSETS)
    parser.add_argument("--output", type=Path, default=APP/"inventory")
    parser.add_argument("--verify", action="store_true", help="visit all reader branches")
    args = parser.parse_args()
    audit(args.resources, args.output, args.verify)
