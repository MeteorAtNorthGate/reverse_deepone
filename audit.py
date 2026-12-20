"""Read-only asset inventory, exact resource matching and route verification."""
import argparse
from collections import Counter
from csv import writer
import json
from pathlib import Path

from assets import Assets, LINKS
from library import Library, AUDIO, interpret
from scenes import SceneLibrary, Visuals
from server import ASSETS, APP


def routes(script, media, scenes=False):
    pending = [()]
    while pending:
        answers = pending.pop()
        reading = interpret(script, answers, media, Visuals(media) if scenes else None)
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


def audit_scenes(library, directory, verify):
    stats, played, missing = Counter(), set(), Counter()
    with (directory/"scenes.csv").open("w", encoding="utf-8-sig", newline="") as fp:
        out = writer(fp)
        out.writerow(["脚本索引","相对路径","版本","组别","选项","图片","视频","语音","缺失语音",
                      "缺失图像或视频","分支路径","已匹配但未播放"])
        for card in library.cards:
            key = card["id"]
            path = library.scripts[key]
            text = library.source.text(path)
            found = {p for p in library.by_id[key] if p in library.playable and not p.startswith("sound/")}
            absent = [p for p in LINKS.findall(text) if p not in library.media]
            missing.update(absent)
            audio = sum(p.startswith("adv/voice/") for p in absent)
            graphic = sum(p.endswith((".jpg",".png",".mp4")) for p in absent)
            used, paths = set(), 0
            if verify:
                for _, frames in routes(text, library.playable, True):
                    paths += 1
                    stats["paths"] += 1
                    stats["frames"] += len(frames)
                    for f in frames:
                        if f.get("voice"):
                            used.add(f["voice"])
                        if f.get("still"):
                            used.add(f["still"])
                        used.update(f["clips"])
                played.update(used)
                if found-used:
                    stats["missed_media"] += len(found-used)
                    print("Unused episode assets",key,sorted(found-used)[:5])
            stats["absent_voice_refs"] += audio
            stats["absent_visual_refs"] += graphic
            stats["with_incomplete_files"] += bool(card["damaged"])
            stats["no_local_picture_or_video"] += not (card["clips"] or card["images"])
            stats["no_local_voice"] += not card["voices"]
            stats["old"] += card["number"].endswith("_old")
            stats["with_clips"] += bool(card["clips"])
            out.writerow([key,path,card["lang"],card["group"],card["choices"],card["images"],card["clips"],
                          card["voices"],audio,graphic,paths,len(found-used) if verify else ""])
    with (directory/"missing.csv").open("w", encoding="utf-8-sig", newline="") as fp:
        out = writer(fp)
        out.writerow(["回想脚本引用但原包没有的路径","出现次数"])
        out.writerows(sorted(missing.items()))
    if verify and stats["missed_media"]:
        raise ValueError("Matched media absent from all reader routes")
    return {**library.stats, "versions": Counter(c["lang"] for c in library.cards),
            "unlinked": len(library.media.keys()-library.linked), "checks":stats,
            "unique_playable":Counter(Path(p).suffix for p in played)}


def audit(base, directory, verify):
    directory.mkdir(parents=True, exist_ok=True)
    library = Library(base)
    library.build_catalog()
    scenes = SceneLibrary(Assets(base))
    extra = audit_scenes(scenes, directory, verify)
    scene_paths = set(scenes.scripts.values())
    indexed = {e.path.relative_to(library.root).as_posix() for e in library.scripts.values()}
    media = library.media
    sizes, kinds, groups = Counter(), Counter(), Counter()
    audio = Counter()
    totals = Counter()
    damaged = []
    with (directory / "files.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        out = writer(handle)
        out.writerow(["相对路径", "分类", "格式", "字节", "离线版用途"])
        for k, size in scenes.source.sizes.items():
            rel = Path(k)
            ext, group = rel.suffix.lower() or "(none)", label(rel)
            kinds[ext] += 1
            groups[group] += 1
            sizes[ext] += size
            usage = ("阅读" if k in indexed else "成人回想" if k in scene_paths else
                     "空媒体文件" if k in scenes.media and not size else
                     "媒体" if k in scenes.linked or k in media else
                     "素材库" if k in scenes.media else "空标记" if k.endswith("/_nul") else "未识别")
            out.writerow([k, group, ext, size, usage])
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
              "replacement_characters":damaged, "scenes":extra,
              "all_episodes":len(library.scripts)+len(scenes.scripts),
              "unsupported_files":len(scenes.source.skipped)}
    if verify and (kinds[".txt"] != result["all_episodes"] or scenes.source.skipped):
        raise ValueError("Incomplete source coverage")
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
