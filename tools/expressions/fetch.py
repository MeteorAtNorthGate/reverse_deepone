"""Fetch the offline portrait lab's fixed public files, resumable and checksum verified."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import shutil
import time

import requests

LAB = Path(__file__).resolve().parents[3] / "expression-lab"
ANIMA = "https://huggingface.co/circlestone-labs/Anima/resolve/main/split_files/"
BIN = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1273-498aef0/"
FACE = "https://huggingface.co/deepghs/imgutils-models/resolve/main/face_detect/"
LANDMARK = "https://huggingface.co/hysts/anime-face-detector-hrnetv2/resolve/main/"
FILES = {
    "torch-cpu": ("https://download-r2.pytorch.org/whl/cpu/torch-2.7.1%2Bcpu-cp312-cp312-win_amd64.whl",
                  215985616,"0bc887068772233f532b51a3e8c8cfc682ae62bef74bf4e0c53526c8b9e4138f"),
    "face": (FACE+"face_detect_v1_best_s.onnx", 44584384,
             "4661a4a9a606059ba83eb97320c8a6c722f87ad54f61b24791184a49e88e5c7c"),
    "points": (LANDMARK+"model.safetensors", 38917560,
               "e71271376406a743c01528a0460637fcc06e72aeeea583f85007cc72dc8b7a4a"),
    "cuda": (BIN+"sd-master-498aef0-bin-win-cuda12-x64.zip", 445925961,
             "3eea85194d56aa1530d325c472336baf38068186c5371c6d3b75878d0976c978"),
    "runtime": (BIN+"cudart-sd-bin-win-cu12-x64.zip", 563452046,
                "fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d"),
    "vulkan": (BIN+"sd-master-498aef0-bin-win-vulkan-x64.zip", 32787183,
               "d90f570394ed9947ea6b3e452c4fea86abad7abef8034233bfc7f29e413429d9"),
    "vae": (ANIMA+"vae/qwen_image_vae.safetensors", 253806246,
            "a70580f0213e67967ee9c95f05bb400e8fb08307e017a924bf3441223e023d1f"),
    "encoder": (ANIMA+"text_encoders/qwen_3_06b_base.safetensors", 1192135096,
                "cd2a512003e2f9f3cd3c32a9c3573f820bb28c940f73c57b1ddaa983d9223eba"),
    "anima": (ANIMA+"diffusion_models/anima-turbo-v1.2.safetensors", 4182230656,
              "61399914175858db09b03f329a93193277a8e682077695b5ee006c12fb22be21"),
}
MIB = 1024*1024


def digest(file):
    h = sha256()
    with file.open("rb") as f:
        for chunk in iter(lambda: f.read(MIB), b""):
            h.update(chunk)
    return h.hexdigest()


def download(key, workers):
    url, size, checksum = FILES[key]
    name = url.split("/")[-1].replace("%2B","+") if key != "points" else "hrnet.safetensors"
    folder = LAB / "downloads"
    folder.mkdir(exist_ok=True,parents=True)
    target = folder / name
    if target.exists():
        if target.stat().st_size!=size or digest(target)!=checksum:
            raise ValueError(f"Unexpected existing file {name}")
        print("Ready",name,flush=True)
        return
    base = folder / (name+".part")
    offset = base.stat().st_size if base.exists() else 0
    if offset>size:
        raise ValueError(f"Oversized partial file for {key}")
    ranges = [(a,min(a+48*MIB,size)) for a in range(offset,size,48*MIB)]
    print(f"{name}  {offset/MIB:.1f} / {size/MIB:.1f} MiB",flush=True)

    def receive(block):
        left,right = block
        work = folder / f"{name}.{left}.range"
        failures = 0
        while failures < 16:
            begin = left + (work.stat().st_size if work.exists() else 0)
            if begin==right:
                return work
            if begin>right:
                raise ValueError("Invalid partial range")
            try:
                end = min(right,begin+16*MIB)
                headers={"Range":f"bytes={begin}-{end-1}", "Accept-Encoding":"identity"}
                with requests.get(url,headers=headers,stream=True,timeout=(15,18)) as resp:
                    if (resp.status_code!=206 or
                            resp.headers.get("Content-Range")!=f"bytes {begin}-{end-1}/{size}"):
                        raise ValueError(f"{resp.status_code} range response invalid")
                    started=time.monotonic()
                    with work.open("ab") as out:
                        for data in resp.iter_content(32*1024):
                            out.write(data)
                            if time.monotonic()-started>50 and out.tell()+left<end:
                                break
                if work.stat().st_size==right-left:
                    return work
                if left+work.stat().st_size>begin:
                    failures=0
                    continue
            except (requests.RequestException,ValueError) as exc:
                # A redirect can contain temporary CDN credentials. Never log its URL.
                print(f"{key} retry at {begin} {type(exc).__name__}",flush=True)
            failures+=1
            time.sleep(min(20,failures))
        raise RuntimeError(f"{name} stopped at {begin}. Rerun to resume.")

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for part in pool.map(receive,ranges):
            with base.open("ab") as dst,part.open("rb") as src:
                shutil.copyfileobj(src,dst,MIB)
            part.unlink()
            print(f"{key}  {base.stat().st_size/MIB:.1f} / {size/MIB:.1f} MiB", flush=True)
    if base.stat().st_size!=size or digest(base)!=checksum:
        raise ValueError(f"Checksum mismatch for {key}")
    base.rename(target)
    print("Verified",name,flush=True)


if __name__=="__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("keys",nargs="+",choices=FILES)
    p.add_argument("--workers",type=int,choices=range(1,9),default=3)
    args=p.parse_args()
    for key in args.keys:
        download(key,args.workers)
