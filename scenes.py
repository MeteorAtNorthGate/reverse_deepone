"""Versioned local ADV episodes and media. Script strings are never evaluated."""
from __future__ import annotations

from collections import Counter
import json
from pathlib import Path
import zipfile

from assets import Assets, LINKS
from library import ART, art_path, MUSIC, ROOM, SPEAKER, interpret, plain

CATEGORIES = {"character": "角色", "other": "特别", "cabin": "小屋", "room": "房间",
              "tutorial": "引导", "gacha": "召唤"}


class Visuals:
    """Keep original still and movie filenames alongside each reader position."""

    def __init__(self, files):
        self.files = files
        self.bg = ""
        self.overlays = {}
        self.movie = []
        self.last = None
        self.hold = 0

    def command(self, cmd, args):
        if cmd == "bg":
            ref = args.partition(",")[0].lstrip("/").removeprefix("download/")
            self.bg = ref if ref in self.files and ref.endswith((".jpg", ".png")) else ""
        elif cmd == "bgoff":
            self.bg = ""
        elif cmd == "sprite":
            path, _, rest = args.partition(",")
            key = rest.partition(",")[0]
            ref = path.lstrip("/").removeprefix("download/")
            if ref in self.files and ref.endswith((".jpg", ".png")):
                self.overlays.pop(key, None)
                self.overlays[key] = ref
        elif cmd == "spriteoff":
            key = args.partition(",")[0]
            if key == "all":
                self.overlays.clear()
            else:
                self.overlays.pop(key, None)
        elif cmd == "movie":
            paths, _, rest = args.partition(",")
            keys = rest.partition(",")[0].split(":")
            self.movie.clear()
            for index, part in enumerate(paths.split(":")):
                ref = part.lstrip("/").removeprefix("download/")
                if ref in self.files and ref.endswith(".mp4"):
                    # Some commands repeat the same label for two different clips.
                    self.movie.append((keys[index] if index < len(keys) else str(index), ref))
        elif cmd == "movieoff":
            for key in args.partition(",")[0].split(":"):
                if key == "all":
                    self.movie.clear()
                else:
                    self.movie = [entry for entry in self.movie if entry[0] != key]
        elif cmd == "wait" and self.unseen():
            value = args.partition(",")[0]
            if value.replace(".", "", 1).isdigit() and len(value) <= 8:
                self.hold = min(10000, self.hold + round(float(value)*1000))

    def state(self):
        image = next(reversed(self.overlays.values()), self.bg)
        return image, tuple(p for _, p in self.movie)

    def unseen(self):
        state = self.state()
        return any(state) and state != self.last

    def snapshot(self):
        self.last = self.state()
        self.hold = 0
        return {"still": self.last[0], "clips": list(self.last[1])}


class SceneLibrary:
    def __init__(self, source: Assets, health=None):
        self.source = source
        self.scripts = {}
        self.cards = []
        self.media = {ref: size for ref, size in source.sizes.items()
                      if ref.endswith((".jpg", ".png", ".mp4", ".mp3"))}
        self.recovery = None
        saved = set()
        if health is None:
            report = Path(__file__).parent / "inventory" / "media-health.json"
            try:
                index = json.loads(report.read_bytes())
                health = index["issues"]
                archive = report.with_name("recovered.zip")
                if index.get("recovered") and archive.is_file():
                    self.recovery = Assets(archive)
                    saved = set(index["recovered"]) & self.recovery.sizes.keys()
            except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile):
                health = {}
        self.issues = {p: result["issue"] for p, result in health.items() if p in self.media
                       and result.get("size")==self.media[p] and "issue" in result}
        self.issues.update({ref:"empty" for ref,size in self.media.items() if size == 0})
        self.recovered = saved & self.issues.keys()
        self.playable = {p for p,n in self.media.items() if n and self.issues.get(p)!="no_frames"}
        self.linked = {ref for ref in (ROOM, MUSIC, *map(art_path, ART)) if ref in self.media}
        self.by_id = {}
        for ref, (folder, family, kind, number), text in source.scripts():
            category, _, group = family.partition("/")
            language = "zh" if folder == "text" else "ja" + folder.removeprefix("text---日文")
            key = f"scene/{language}/{family}/{kind}/{number}"
            label = CATEGORIES[category]
            if kind == "adultw":
                label += " W"
            names = Counter(plain(n.rstrip(",")) for n in SPEAKER.findall(text))
            names.pop("", None)
            names.pop("？？？", None)
            refs = dict.fromkeys(LINKS.findall(text))
            found = [p for p in refs if p in self.media]
            self.linked.update(found)
            self.by_id[key] = found
            valid = [p for p in found if p in self.playable]
            self.scripts[key] = ref
            self.cards.append({
                "id": key, "group": group, "category": category, "kind": kind,
                "lang": language, "number": number, "title": f"{label}　{number}",
                "names": [n[:36] for n, _ in names.most_common(4)],
                "choices": text.count("\nselect,"),
                "images": sum(p.endswith((".jpg", ".png")) for p in valid),
                "clips": sum(p.endswith(".mp4") for p in valid),
                "voices": sum(p.startswith("adv/voice/") for p in valid),
                "damaged": sum(p in self.issues for p in found),
                "missing": sum(p not in self.media and not p.startswith("sound/") for p in refs)
            })
        self.cards.sort(key=lambda e: (e["lang"] != "zh", e["category"] != "character",
                                       e["category"], e["group"], e["kind"], e["number"]))
        self.stats = {"source": "pack" if source.packed else "folder" if source.sizes else "missing",
                      "count": len(self.cards), "media": len(self.media),
                      "empty": sum(not size for size in self.media.values()), "damaged":len(self.issues),
                      "recovered":len(self.recovered), "unplayable":len(self.media)-len(self.playable),
                      "clips": sum(p.endswith(".mp4") for p in self.media),
                      "images": sum(p.endswith((".jpg", ".png")) for p in self.media),
                      "voices": sum(p.startswith("adv/voice/") for p in self.media)}

    def read(self, key, answers=()):
        text = self.source.text(self.scripts[key])
        result = interpret(text, answers, self.playable, Visuals(self.playable))
        result["assets"] = self.by_id[key]
        result["issues"] = {p:self.issues[p] for p in result["assets"] if p in self.issues}
        result["recovered"] = [p for p in result["assets"] if p in self.recovered]
        return result

    def listing(self):
        return {"files": sorted(self.media.items()), "unlinked": sorted(self.media.keys() - self.linked),
                "issues":self.issues, "recovered":sorted(self.recovered)}
