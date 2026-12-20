"""Read the non-explicit story roster and locate faces. Only writes coordinates and counts."""
from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path
import argparse
import json
import sys

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
LAB = ROOT.parent / "expression-lab"
DOWNLOAD = LAB / "downloads"
SOURCE = ROOT.parent / "resources/download"
sys.path.insert(0,str(ROOT))
from library import ART, FIGURE, Library, MOODS, PORTRAITS, art_path, expression


def save(name, data):
    (LAB/name).write_text(json.dumps(data,ensure_ascii=False,indent=1)+"\n",encoding="utf8")


def roster():
    lib = Library.packed(ROOT/"build/stories.zip") if (ROOT/"build/stories.zip").exists() else Library(SOURCE)
    stories = {item for chapter in lib.chapters.values() for item in chapter}
    if lib.cards is None:
        lib.build_catalog()
    aliases = defaultdict(Counter)
    for card in lib.cards:
        if card["category"]=="character" and card["names"]:
            aliases[card["group"]][card["names"][0]] += 1
    uses = defaultdict(Counter)
    campaign = defaultdict(Counter)
    for id, story in lib.scripts.items():
        for line in story.read().splitlines():
            parts = line.strip().split(",",3)
            if parts[0]!="spriteatlas" or len(parts)<4:
                continue
            m = FIGURE.search(parts[1])
            if not m or m[1] not in PORTRAITS:
                continue
            art = PORTRAITS[m[1]]
            mood = expression(parts[2])
            if mood in MOODS:
                uses[art][mood] += 1
                if id in stories:
                    campaign[art][mood] += 1
    result = {}
    for art in sorted(ART):
        result[art] = dict(path=art_path(art),uses=dict(uses[art]),campaign=dict(campaign[art]),
                           aliases=[n for n, _ in aliases[art[:4]].most_common(5)])
    save("roster.json",result)
    print("Story expressions",sum(len(v) for v in uses.values()),"main",sum(len(v) for v in campaign.values()))


def pixels(art):
    # Ignore the palette's invisible colours when computing detector features.
    data = cv2.imdecode(np.frombuffer((SOURCE/art_path(art)).read_bytes(),np.uint8), cv2.IMREAD_UNCHANGED)
    assert data.shape==(1200,1200,4)
    alpha = data[:,:,3:4].astype(np.float32)/255
    return (data[:,:,:3] * alpha + 127*(1-alpha)).astype(np.uint8)


def boxes():
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads=4
    session = ort.InferenceSession(str(DOWNLOAD/"face_detect_v1_best_s.onnx"),
                                   sess_options=options,providers=["CPUExecutionProvider"])
    result = {}
    for i,art in enumerate(sorted(ART)):
        # All extracted portraits use a square canvas. Prefer large central faces.
        image = pixels(art)[160:800,280:920,::-1]
        features = np.ascontiguousarray(image.transpose(2,0,1)[None],dtype=np.float32)/255
        out = session.run(None,{"images":features})[0][0]
        cx,cy,w,h,prob = out
        rank = prob * np.clip(np.minimum(w,h)/68,.15,1.0)/(1+((cx-320)/265)**2)
        k = rank.argmax()
        result[art] = [round(float(v),3) for v in
                       (cx[k]+280,cy[k]+160,w[k],h[k],prob[k])]
        if i%20==0 or prob[k]<.65:
            print(art,result[art],flush=True)
    save("boxes.json",result)


def landmarks():
    import torch
    from anime_face_detector.detector import LandmarkDetector
    torch.set_num_threads(4)
    detector = LandmarkDetector(DOWNLOAD/"hrnet.safetensors",device="cpu")
    boxes = json.loads((LAB/"boxes.json").read_bytes())
    corrections = LAB/"boxes.review.json"
    if corrections.exists():
        boxes.update(json.loads(corrections.read_bytes()))
    result={}
    for i,art in enumerate(sorted(ART)):
        x,y,w,h,p = boxes[art]
        bbox = np.array([x-.535*w,y-.535*h,x+.535*w,y+.535*h,p],np.float32)
        with torch.inference_mode():
            points = detector(pixels(art),boxes=[bbox])[0]["keypoints"]
        result[art] = [[round(float(v),3) for v in row] for row in points]
        if i%20==0 or np.mean(points[:,2])<.55:
            print(art,round(float(np.mean(points[:,2])),3),flush=True)
    save("points.json",result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stages",nargs="+",choices=("roster","boxes","landmarks"))
    for stage in parser.parse_args().stages:
        {"roster":roster,"boxes":boxes,"landmarks":landmarks}[stage]()
