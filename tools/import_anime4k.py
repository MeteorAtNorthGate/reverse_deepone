"""Extract only the Anime4K model numbers, never execute third-party shader code.

Source layout: Magpie v0.10.3, effects/Anime4K/Anime4K_Upscale_Denoise_L.hlsl
Model: Anime4K_Upscale_Denoise_CNN_x2_L, MIT, bloc97.
"""
import argparse
import json
import math
from pathlib import Path
import re

FILENAME = "Anime4K_Upscale_Denoise_L.hlsl"
MODEL = "Anime4K_Upscale_Denoise_CNN_x2_L"
OUTPUT = Path(__file__).resolve().parents[1] / "superres" / "denoise_l.json"


def numbers(text, count):
    values = list(map(float, text.split(",")))
    if len(values) != count or not all(math.isfinite(x) for x in values):
        raise ValueError("Unexpected coefficients")
    return values


def extract(source):
    chunks = source.split("//!PASS ")
    if MODEL not in chunks[0] or len(chunks) != 5:
        raise ValueError("Expected four passes of " + MODEL)
    layers = []
    for i, chunk in enumerate(chunks[1:]):
        # x changes more slowly than y in all four convolution kernels.
        if i==0:
            labels = [f"src[i{x}][j{y}]" for x in (" - 1",""," + 1") for y in (" - 1",""," + 1")]
        else:
            labels = [sign+pixel+channel for sign in ("","n") for channel in ("1","2")
                      for pixel in "abcdefghi"]
        targets = re.findall(r"MF4 target(\d) = {([^}]+)};", chunk)
        if len(targets) != (3 if i==3 else 2):
            raise ValueError("Unexpected output count")
        outputs = []
        for index, bias in targets:
            rx = rf"target{index} = MulAdd\(([^,]+), MF(\d)x4\(([^)]+)\), target{index}\);"
            weights = re.findall(rx, chunk)
            if [n.strip() for n,_,_ in weights] != labels:
                raise ValueError("Unexpected convolution sample order")
            outputs.append([numbers(bias,4),*(numbers(m,12 if i==0 else 16) for _,_,m in weights)])
        layers.append(outputs)
    return {"model":MODEL, "layers":layers}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("magpie",type=Path,help="Path to the Magpie installation")
    parser.add_argument("--check",action="store_true")
    args = parser.parse_args()
    path = args.magpie / "effects" / "Anime4K" / FILENAME
    model = extract(path.read_text("utf-8-sig"))
    if args.check:
        if json.loads(OUTPUT.read_bytes())!=model:
            raise SystemExit("Model mismatch")
    else:
        OUTPUT.parent.mkdir(exist_ok=True)
        # Keep a row per matrix for readable diffs.
        data = json.dumps(model,separators=(",",":")).replace("],[","],\n[")
        OUTPUT.write_text(data+"\n",encoding="utf-8")
    print("Verified",model["model"],sum(len(matrix) for layer in model["layers"]
                                          for output in layer for matrix in output),"parameters")


if __name__=="__main__":
    main()
