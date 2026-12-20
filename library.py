"""Index the supplied text pack and interpret a non-executable subset of ADV."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from html import unescape
from pathlib import Path
import json
import os
import re
import zipfile

# Main-story routes. Versioned scene scripts share interpret() via scenes.py.
CATEGORIES = {
    "quest": "quest/*/*.txt",
    "event": "event/*/*.txt",
    "character": "character/*/extra/*.txt",
    "room": "room/*.txt",
    "memorial": "memorial/*.txt",
}
# Visual replacements for missing sprite atlases. Keys are script character IDs.
PORTRAITS = {
    "1001": "100103", "1002": "100203", "1003": "100303", "1004": "100403",
    "1005": "100502", "1007": "100703", "1008": "100802", "1009": "100902",
    "1010": "101002", "1011": "101102", "1012": "101202", "1013": "101302",
    "1014": "101405", "1015": "101502", "1016": "101602", "1017": "101703",
    "1018": "101802", "1019": "101902", "1020": "102002", "1021": "102102",
    "1022": "102202", "1023": "102302", "1024": "102402", "1025": "102502",
    "1027": "102703", "1028": "102803", "1029": "102903", "1033": "103303",
    "1035": "103506", "1041": "104104", "1042": "104205",
}
PORTRAITS.update({code[:4]: code for code in """
    103003 103103 103203 103403 103603 103704 103803 103903 104003 104304 104503
    104604 104704 104803 104903 105003 105103 105204 105304 105404 105703 105803
""".split()})
for group in (*range(1801,1818), *range(1901,1924), *range(1925,1930),
              *range(1933,1957), *range(1958,1965)):
    PORTRAITS[str(group)] = f"{group}04"
EXTRA_ART = {
    "100102", "100104", "100105", "100106", "100107", "100202", "100205",
    "100302", "100305", "100402", "100702", "100704", "100707", "101403",
    "102904", "102905", "104204", "104206", "104207",
}
ART = frozenset(PORTRAITS.values()) | EXTRA_ART
ROOM = "bg/bg_10010300.jpg"
MUSIC = "sound/bgm/bgm005.mp3"
VOICE = re.compile(r"adv/voice/character/\d+/[A-Za-z\d_]+\.mp3")
RUBY = re.compile(r"<ruby>([^<|]*)\|[^<]*</ruby>", re.I)
MARKUP = re.compile(r"</?[a-zA-Z][^>]*>")
CHOICE = re.compile(r"^(?:選項|选项|選択肢)\s*[0-9０-９]+[.、:：\s]*")
CONDITION = re.compile(r"(\w+)_===_(\d+)")
ASSIGN = re.compile(r"(\w+)_=_(\d+)")
FIGURE = re.compile(r"character/(\d{4})")
MOODS = ("smile", "sad", "anger", "surprise", "shy")
FACE_TOKEN = re.compile(r"(normal|unique|" + "|".join(MOODS) + r")\d*")
ID = re.compile(r"\d+(?:_CN)?")
SPEAKER = re.compile(r"^name,([^\n]+)", re.M)
LINE = re.compile(r"^msg,[\d.]+,(.+)", re.M)
AUDIO = re.compile(r"^playvoice,\d+,/?download/([^,\n]+\.mp3)", re.M)


def plain(text: str) -> str:
    text = RUBY.sub(r"\1", text)
    text = MARKUP.sub("", text)
    return unescape(text.replace(r"\n", "\n")).strip()


def inside(root: Path, path: Path) -> bool:
    return not path.is_symlink() and path.resolve().is_relative_to(root)


def art_path(code: str) -> str:
    return f"character/{code}/adv/image/{code}.png"


def expression(spec: str) -> str:
    """Read a tagged face from an ADV sprite. Unidentified variants keep the original."""
    for token in reversed(spec.lower().split(":")):
        if match := FACE_TOKEN.fullmatch(token.strip()):
            return match[1] if match[1] in MOODS else "normal"
    return "normal"


def actor_frame(actors, light="", limit=3):
    cast = sorted(actors.values(), key=lambda a: a[1])
    main = actors.get(light)
    if main is None and len(actors) == 1:
        main = cast[0]
    if len(cast) > limit:
        cast = sorted(sorted(cast, key=lambda a: (a != main, abs(a[1])))[:limit],
                      key=lambda a: a[1])
    result = dict(cast=[a[0] for a in cast], focus=main[0] if main else "")
    # Positions can legitimately share an art ID with different expressions.
    if any(a[2] != "normal" for a in cast):
        result["expressions"] = [a[2] for a in cast]
    return result


def interpret(script: str, choices=(), media=frozenset(), visuals=None) -> dict:
    """Replay from the start, stopping at the first unanswered prompt.

    Replaying preserves background, speakers, branch-local variables and actors
    when the player rewinds or changes their answer. No script code is executed.
    """
    frames = []
    actors, variables = {}, {}
    branches = []
    active, waiting = True, False
    speaker = pending_voice = light = ""
    bg = "archive"
    number = 0
    recent = None
    unseen_cast = False
    hold = 0
    before = []
    for raw in script.splitlines():
        line = raw.strip().rstrip(",")
        cmd, _, args = line.partition(",")
        if cmd in ("if", "elseif"):
            cond = CONDITION.fullmatch(args)
            if cmd == "if":
                name = cond[1] if cond else ""
                # Some events omit the outer endif and start the next sibling
                # with another if,s1_===_... after one or more nested choices.
                if name and name != "select":
                    for i in range(len(branches)-1, -1, -1):
                        if branches[i][2] == name:
                            active = branches[i][0]
                            del branches[i:]
                            break
                branches.append([active, False, name])
            if not branches:
                continue
            parent, taken, _ = branches[-1]
            active = bool(parent and not taken and cond and
                          variables.get(cond[1]) == int(cond[2]))
            branches[-1][1] |= active
            continue
        if cmd == "endif":
            if branches:
                active = branches.pop()[0]
            continue
        if not active:
            continue
        # Some montages show new actors for a timed hold, then clear them all
        # before anyone speaks. Keep these separate from saved dialogue indices.
        if visuals is None and cmd and cmd != "endwait":
            if hold and cmd == "spriteoff" and args.partition(",")[0] == "all":
                before.append(dict(bg=bg, hold=hold, **actor_frame(actors, limit=6)))
            hold = 0
            if (cmd == "wait" and unseen_cast and actors
                    and re.fullmatch(r"\d{1,2}(?:\.\d+)?", args)):
                hold = min(10000, round(float(args)*1000))
        if visuals is not None:
            # A cut can have a timed still without a msg or clickwait. Preserve
            # it before a following command replaces the visible source.
            if cmd in ("bg", "bgoff", "movie", "movieoff") and visuals.unseen():
                frames.append(dict(text="", name="", bg=bg, voice="", cast=[], focus="",
                                   hold=visuals.hold, **visuals.snapshot()))
            if cmd == "playvoice" and pending_voice:
                frames.append(dict(text="", name="", bg=bg, voice=pending_voice,
                                   cast=[], focus="", **visuals.snapshot()))
                pending_voice = ""
            visuals.command(cmd, args)
        if cmd == "val":
            if m := ASSIGN.fullmatch(args):
                variables[m[1]] = int(m[2])
        elif cmd == "select":
            options = [CHOICE.sub("", plain(x)) for x in args.split(",") if x.strip()]
            if not options:
                continue
            selected = choices[number] if number < len(choices) else 0
            if type(selected) is not int or selected not in range(1, len(options)+1):
                selected = 0
            frames.append(dict(options=options, index=number, selected=selected, bg=bg))
            if before:
                frames[-1]["before"], before = before, []
            unseen_cast = False
            if visuals is not None:
                frames[-1].update(visuals.snapshot())
            if not selected:
                waiting = True
                break
            number += 1
            variables["select"] = selected
        elif cmd == "name":
            speaker = plain(args)
        elif cmd == "msg":
            text = plain(args.partition(",")[2])
            if not text:
                continue
            recent = dict(text=text, name=speaker, bg=bg, voice=pending_voice,
                          **actor_frame(actors, light))
            if before:
                recent["before"], before = before, []
            unseen_cast = False
            if visuals is not None:
                recent.pop("expressions", None)
                recent.update(visuals.snapshot())
            frames.append(recent)
            pending_voice = ""
        elif cmd == "clickwait":
            if visuals is not None and (visuals.unseen() or pending_voice):
                frames.append(dict(text="", name="", bg=bg, voice=pending_voice,
                                   cast=[], focus="", **visuals.snapshot()))
            recent = None
            pending_voice = ""
        elif cmd == "playvoice":
            ref = args.partition(",")[2].split(",")[0].lstrip("/").removeprefix("download/")
            if VOICE.fullmatch(ref) and ref in media:
                if recent is not None and not recent["voice"]:
                    recent["voice"] = ref
                else:
                    pending_voice = ref
        elif cmd == "spriteatlas":
            fields = args.split(",")
            if len(fields) >= 4 and (m := FIGURE.search(fields[0])):
                key, x = fields[2:4]
                if m[1] in PORTRAITS and art_path(PORTRAITS[m[1]]) in media:
                    pos = int(float(x)) if re.fullmatch(r"-?\d+(\.\d+)?", x) else 0
                    actors[key] = (PORTRAITS[m[1]], pos, expression(fields[1]))
                    unseen_cast = True
                else:
                    actors.pop(key, None)
        elif cmd == "anm" and args.startswith("tint,"):
            parts = args.split(",")
            if len(parts) > 2:
                if parts[2].startswith("255"):
                    light = parts[1]
                elif len(actors) == 2:
                    light = next((k for k in actors if k != parts[1]), "")
        elif cmd == "spriteoff":
            key = args.split(",")[0]
            if key == "all":
                actors.clear()
                unseen_cast = False
            else:
                actors.pop(key, None)
        elif cmd in ("bg", "roombg"):
            ref = args.split(",")[0]
            if cmd == "roombg" or ref.endswith(ROOM):
                bg = "room" if ROOM in media else "archive"
            elif ref.startswith("color_") or ref.endswith("/black.jpg"):
                bg = "night"
            elif "bg_1001" in ref:
                bg = "archive"
            else:
                bg = "ruins"
    return {"frames": frames, "waiting": waiting, "answered": number}


@dataclass(frozen=True)
class Script:
    key: str
    category: str
    group: str
    path: Path | zipfile.Path

    def read(self):
        return self.path.read_text("utf-8-sig", errors="replace")

    def summary(self, text):
        names = Counter(plain(m.rstrip(",")) for m in SPEAKER.findall(text))
        names.pop("", None)
        names.pop("？？？", None)
        first = next((t for m in LINE.finditer(text)
                      if (t := plain(m[1].rstrip(",")))), "")
        return dict(id=self.key, group=self.group, category=self.category,
                    title=first.replace("\n", " ")[:50],
                    names=[n for n, _ in names.most_common(4)],
                    choices=text.count("\nselect,"))


class Library:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.scripts = {}
        self.media = {}
        self.chapters = {}
        text = self.root / "adv/text"
        for cat, pattern in CATEGORIES.items():
            for path in sorted(text.glob(pattern)):
                group = path.relative_to(text).parts[1] if cat in ("character", "quest", "event") else ""
                if not ID.fullmatch(path.stem) or (group and not ID.fullmatch(group)):
                    continue
                if not inside(self.root, path):
                    continue
                key = f"{cat}/{group or '0'}/{path.stem}"
                self.scripts[key] = Script(key, cat, group, path)
                # 100110001..152 are an interleaved, separately numbered collection.
                if cat == "quest" and not path.stem.startswith("100110"):
                    self.chapters.setdefault(group, []).append(key)
        for ref in [ROOM, MUSIC, *map(art_path, ART)]:
            path = self.root / ref
            if path.is_file() and inside(self.root, path):
                self.media[ref] = path
        # Only register actual files referred to by readable episodes.
        self.cards = None

    @classmethod
    def packed(cls, archive: Path):
        """Use the same parser without extracting thousands of tiny files."""
        pack = zipfile.Path(archive)
        index = json.loads((pack / "index.json").read_bytes())
        obj = cls.__new__(cls)
        obj.root = pack
        obj.chapters = index["chapters"]
        obj.cards = index["cards"]
        obj.media = {ref: pack / ref for ref in index["media"]}
        obj.scripts = {c["id"]: Script(c["id"], c["category"], c["group"],
                                      pack / ("story/" + c["id"] + ".txt"))
                       for c in obj.cards}
        return obj

    def build_catalog(self):
        cards, voices = [], set()
        for entry in self.scripts.values():
            text = entry.read()
            cards.append(entry.summary(text))
            for ref in AUDIO.findall(text):
                if VOICE.fullmatch(ref):
                    voices.add(ref)
        # Index the actual directories once. Tens of thousands of unsuccessful
        # per-line stat calls can otherwise dominate startup on hard disks.
        for folder in {ref.rpartition("/")[0] for ref in voices}:
            directory = self.root / folder
            if not directory.is_dir() or not inside(self.root, directory):
                continue
            with os.scandir(directory) as entries:
                for item in entries:
                    ref = folder + "/" + item.name
                    if ref in voices and item.is_file(follow_symlinks=False):
                        path = Path(item.path)
                        if inside(self.root, path):
                            self.media[ref] = path
        self.cards = cards

    def manifest(self):
        return dict(chapters=list(self.chapters.values()),
                    portraits={k: v for k,v in PORTRAITS.items() if art_path(v) in self.media},
                    count=len(self.scripts), music=MUSIC if MUSIC in self.media else "",
                    art=sorted(code for code in ART if art_path(code) in self.media))
