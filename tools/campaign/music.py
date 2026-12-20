"""Make the private offline soundtrack from ordinary, user-provided MP3s."""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import random
import re
import shutil
import subprocess

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "score"
TRACKS = {
    # Local file stem, seconds of introductory silence/build-up to skip, LUFS
    "release": ("Wall5 Project - 力の解放", 0, -17),
    "duel": ("光宗信吉 - 熱き決闘者たち", 1.02, -17),
    "clear": ("遠藤正明 - Clear Mind", 2.40, -17),
    "overlap": ("KIMERU - Overlap", 1.88, -17),
    "aquarium": ("StudioEIM - Aquarium", 0, -20),
    "wood": ("StudioEIM - Sleepy Wood", .93, -20),
    "voyage": ("StudioEIM - 神秘的航行", 0, -20),
    "tender": ("梶浦由記 - A Tender Feeling", 0, -20),
    "will": ("梶浦由記 - Will", 0, -20),
}


def ffmpeg():
    exe = shutil.which("ffmpeg")
    if not exe:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
    return [exe, "-hide_banner", "-nostdin", "-y"]


def invoke(args, data=None):
    result = subprocess.run(args, input=data, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=300)
    msg = result.stderr.decode("utf8", errors="replace")
    if result.returncode:
        raise RuntimeError(msg[-900:])
    return msg


def encode(src, dest, filters, samples=None):
    temp = dest.with_suffix(".working.mp3")
    invoke(src + ["-map", "0:a:0", "-vn", "-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
                  "-af", filters, "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame",
                  "-b:a", "160k", "-id3v2_version", "0", "-write_id3v1", "0", str(temp)], samples)
    if temp.stat().st_size < 18000:
        raise ValueError(dest)
    temp.replace(dest)


def render(job):
    key, path = job
    _, start, target = TRACKS[key]
    src = ffmpeg() + ["-ss", str(start), "-i", str(path)]
    dest = OUT / (key+".mp3")
    norm = f"loudnorm=I={target}:LRA=15:TP=-1.8"
    diagnostic = invoke(src + ["-map", "0:a:0", "-vn", "-af", norm+":print_format=json", "-f", "null", "-"])
    measured = json.loads(re.search(r'\{\s*"input_i".*?\}', diagnostic, re.S)[0])
    norm += ":measured_I={input_i}:measured_LRA={input_lra}:measured_TP={input_tp}:measured_thresh={input_thresh}:offset={target_offset}:linear=true".format(**measured)
    encode(src, dest, norm+",aresample=44100,afade=t=in:d=0.025")
    print(key, dest.stat().st_size, measured["input_i"], "->", target, flush=True)


def breaking_glass():
    """A soft low impact, two crack transients and scattered stereo glass harmonics."""
    sr = 44100
    random.seed(20261220)
    rng = np.random.default_rng(219)
    mix = np.zeros((round(sr*1.64), 2))
    def layer(x, start, pan=0):
        i = round(sr * start)
        a = x[:len(mix)-i]
        mix[i:i+len(a)] += a[:,None] * np.sqrt([1-pan, 1+pan])
    t = np.arange(sr)/sr
    layer(.48*np.cos(2*np.pi*(42*t+99*t*np.exp(-8*t)))*np.exp(-10*t), .018)
    for start,gain in ((.012,.30),(.077,.14),(.212,.36)):
        x = rng.normal(size=sr)
        layer(gain*np.diff(x, prepend=0)*np.exp(-62*t),start,random.uniform(-.25,.25))
    for i in range(138):
        base = random.uniform(850,4880)
        a = random.uniform(.01,.06)
        x = sum((1/(k+1))*np.sin(2*np.pi*base*r*t) for k,r in enumerate((1,1.42,2.61,3.84)))
        layer(x*a*np.exp(-t*random.uniform(7,43)), random.triangular(.12, .98, .26),random.uniform(-1,1))
    tail = np.arange(len(mix))/sr
    for channel in range(2):
        x = rng.normal(size=len(mix))
        x = np.convolve(x,np.hanning(36)/18,'same')
        mix[:,channel] += x*.23*np.exp(-((tail-.33)/.19)**2)
    mix *= .68/np.max(np.abs(mix))
    mix[-2205:] *= np.linspace(1,0,2205)[:,None]
    src = ffmpeg()+["-f","f32le","-ar",str(sr),"-ac","2","-i","pipe:0"]
    encode(src,OUT/"fracture.mp3","highpass=f=35",mix.astype('<f4').tobytes())


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path,help="Path to local MP3 collection")
    parser.add_argument("--force",action="store_true")
    args=parser.parse_args()
    OUT.mkdir(exist_ok=True)
    sources={p.stem:p for p in args.folder.rglob("*.mp3") if p.is_file()}
    jobs=[(k,sources[title]) for k,(title,_,_) in TRACKS.items()
          if args.force or not (OUT/(k+".mp3")).exists()]
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        list(pool.map(render,jobs))
    breaking_glass()
    for path in sorted(OUT.glob("*.mp3")):
        print(path.stem, hashlib.sha256(path.read_bytes()).hexdigest()[:12], path.stat().st_size)
