"""Render just the short reactions used on reachable quest paths."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import shutil
import sys

from catalog import HERE, LAB
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))
from audit import routes
from library import Library
from quest_voice import select_reactions

TAKES = LAB / "reactions"
WEB = ROOT / "web/reactions"
# (casual, polite, short gloss for the replay tooltip, expression)
CUES = {
    "morning": ("おはよう。","おはようございます。","早上好","smile"),
    "thanks": ("ありがとう。","ありがとうございます。","谢谢","smile"),
    "sorry": ("ごめんね。","ごめんなさい。","对不起","sad"),
    "wait": ("待って！","待ってください！","等一下","surprise"),
    "move": ("どいて！","どいてください！","让开！","anger"),
    "danger": ("危ない！","危ない！","小心","anger"),
    "go": ("行くよ！","行きます！","上吧","anger"),
    "okay": ("大丈夫？","大丈夫ですか？","没事吧","sad"),
    "why": ("どうして…？","なぜですか？","为什么","sad"),
    "impossible": ("まさか…！","まさか…！","难道","surprise"),
    "see": ("なるほど。","なるほど。","原来如此","normal"),
    "understood": ("わかった。","わかりました。","明白了","normal"),
    "no": ("ううん。","いいえ。","不","normal"),
    "yes": ("うん。","はい。","嗯","normal"),
    "laugh": ("えへへっ。","ふふっ。","轻笑","smile"),
    "hey": ("ねえ。","あのね。","嗨","smile"),
    "hesitate": ("えっと…","あの…","迟疑","shy"),
    "shock": ("そんな…","そんな…","怎么会","sad"),
    "startle": ("ええっ？","えっ？","诶","surprise"),
    "strain": ("くっ…！","うっ…！","吃力","anger"),
    "sigh": ("はぁ…","ふぅ…","叹息","sad"),
    "question": ("んっ？","おや？","疑问","normal"),
    "soft": ("ふふっ。","ふふっ。","微笑","smile"),
    "breath": ("あっ。","あっ。","轻声","normal"),
}
POLITE = set("1002 1003 1004 1005 1007 1008 1009 1010 1011 1016 1017 1023 1024 1044 1048 1051 1053 1094 1816".split())
# Guests share the same three public voice sources and the home studio's
# global pitch offset. Each has a separate blend, pitch, pace and intensity.
GUESTS = {
    "1005": ((.18,.70,.12),.923,1.02,.54), "1006": ((.40,.00,.60),1.028,.99,.74),
    "1008": ((.82,.18,.00),.966,.97,.66), "1010": ((.00,.60,.40),.975,1.05,.61),
    "1011": ((.13,.00,.87),.992,.96,.71), "1016": ((.79,.21,.00),.926,1.05,.61),
    "1017": ((.15,.65,.20),.897,.96,.44), "1022": ((.55,.00,.45),.967,1.02,.63),
    "1023": ((.38,.62,.00),.943,1.06,.68), "1024": ((.23,.00,.77),1.022,.92,.75),
    "1026": ((.00,.97,.03),.858,.96,.48), "1041": ((.94,.06,.00),1.014,.97,.83),
    "1043": ((.17,.08,.75),.935,1.06,.52), "1044": ((.43,.57,.00),.907,1.01,.54),
    "1046": ((.04,.56,.40),1.029,.91,.74), "1048": ((.41,.00,.59),.998,1.06,.61),
    "1051": ((.33,.00,.67),.969,.95,.63), "1052": ((.52,.48,.00),1.025,.94,.71),
    "1053": ((.00,.82,.18),.91,1.08,.50), "1054": ((.07,.00,.93),1.037,.98,.58),
    "1055": ((.86,.00,.14),1.012,.94,.78), "1094": ((.14,.86,.00),.958,.96,.50),
    "1816": ((.25,.30,.45),.964,1.03,.60),
}


def plan():
    lib = Library.packed(ROOT / "build/stories.zip")
    need = Counter()
    count = episodes = lines = 0
    quiet = []
    for chapter in lib.chapters.values():
        for key in chapter:
            episodes += 1
            used = False
            for answers, frames in routes(lib.scripts[key].read(), lib.media):
                count += 1
                lines += sum(bool(r.get("text")) for r in frames)
                for _, speaker, cue in select_reactions(key, frames):
                    need[(speaker,cue)] += 1
                    used = True
            if not used:
                quiet.append(key)
    print(episodes, "episodes,", count, "paths,", lines, "lines,", sum(need.values()),
          "cues including repeated branches,", len(need), "unique clips,",
          len({s for s,c in need}), "partners,", len(quiet), "silent episodes", flush=True)
    if quiet: print("Quiet", quiet)
    tasks = {}
    for unit, cue in sorted(need):
        key = "R" + unit + "-" + cue
        row = CUES[cue]
        tasks[key] = dict(id=key,unit=unit,ja=row[int(unit in POLITE)],zh=row[2],
                          mood=row[3],short=True,cue=cue)
    return tasks


def render(tasks, threads, ids, take):
    import synthesize as studio
    import torch
    studio.CAST.update(GUESTS)
    wanted = ids or list(tasks)
    if set(wanted)-tasks.keys():
        raise ValueError("Unknown reaction")
    TAKES.mkdir(exist_ok=True)
    torch.set_num_threads(threads)
    torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    with torch.inference_mode():
        model = studio.Studio()
        for unit in sorted({tasks[key]["unit"] for key in wanted}):
            model.set_partner(unit)
            for key in wanted:
                line = tasks[key]
                if line["unit"] != unit:
                    continue
                try:
                    studio.record(model,line,take,TAKES)
                except ValueError as exc:
                    print("CHECK",key,str(exc),flush=True)


def export(tasks):
    import synthesize as studio
    studio.CAST.update(GUESTS)
    result = {}
    for key,row in tasks.items():
        path = TAKES / (key + ".mp3")
        meta = json.loads(path.with_suffix(".json").read_bytes())
        assert meta["signature"] == studio.fingerprint(row,meta["take"]), key
        assert hashlib.sha256(path.read_bytes()).hexdigest() == meta["sha256"], key
        result.setdefault(row["unit"], {})[row["cue"]] = {
            "unit":row["unit"], "ja":row["ja"], "zh":row["zh"], "ms":meta["ms"],
            "clip":path.name+"?v="+meta["sha256"][:12]}
    WEB.mkdir(parents=True,exist_ok=True)
    for key in tasks:
        shutil.copyfile(TAKES/(key+".mp3"),WEB/(key+".mp3"))
    if {p.stem for p in WEB.glob("*.mp3")} != set(tasks):
        raise ValueError("Unexpected recordings in the reaction directory")
    (WEB/"index.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),"utf8")
    print("Verified and exported", len(tasks), "reactions",flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan",action="store_true")
    parser.add_argument("--export",action="store_true")
    parser.add_argument("--take",type=int)
    parser.add_argument("--threads",type=int,default=6)
    parser.add_argument("ids",nargs="*")
    args = parser.parse_args()
    tasks = plan()
    if args.export:
        export(tasks)
    elif not args.plan:
        render(tasks,args.threads,args.ids,args.take)
