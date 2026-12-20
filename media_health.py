"""Read-only container and audio length checks. Never modify or synthesize media."""
from collections import Counter
from pathlib import Path
import argparse
import csv
import json
import shutil
import struct
import subprocess
import tempfile
import zipfile

from assets import Assets, PACKNAME

ROOT = Path(__file__).resolve().parent
LABELS = {"empty":"空文件","short":"录音长度不足","header":"无法识别文件头",
          "end":"缺少图像结束标记","boxes":"视频容器不完整","no_frames":"缺少视频帧"}


def mp3_length(buf):
    """Read the optional Xing/Info byte-count field, excluding leading ID3v2 data."""
    start = 0
    if buf[:3] == b"ID3" and len(buf) >= 10:
        start = 10 + sum((value & 127) << (7*i) for i,value in enumerate(reversed(buf[6:10])))
    for offset in (13,15,21,23,36,38):
        at = start+offset
        if buf[at:at+4] not in (b"Xing",b"Info") or len(buf) < at+16:
            continue
        flags = int.from_bytes(buf[at+4:at+8],"big")
        if flags & 2:
            pos = at + (12 if flags & 1 else 8)
            return start + int.from_bytes(buf[pos:pos+4],"big")
    return None


def trim_incomplete_frame(data):
    """Keep only whole frames in an untagged MPEG-1 Layer III prefix."""
    rates = (44100,48000,32000,0)
    kbps = (0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0)
    pos = 0
    while pos+4 <= len(data):
        if data[pos]!=255 or data[pos+1]&0xfe!=0xfa:
            return data  # Unsupported header or leading tag. Let FFmpeg probe it.
        flags = data[pos+2]
        rate = rates[flags>>2 & 3]
        bitrate = kbps[flags>>4]
        if not rate or not bitrate:
            return data
        size = 144000*bitrate//rate + (flags>>1 & 1)
        if pos+size > len(data):
            break
        pos+=size
    return data[:pos] if pos else data


def video_boxes(fp, start, length):
    """Validate the extent of top-level MP4 boxes without decoding any video."""
    seen = set()
    pos = 0
    while pos+8 <= length:
        fp.seek(start+pos)
        size, kind = struct.unpack(">I4s",fp.read(8))
        seen.add(kind)
        if size==1:
            if pos+16>length:
                return "boxes", None
            size = int.from_bytes(fp.read(8),"big")
        elif size==0:
            size = length-pos
        if size<8 or pos+size>length:
            if b"mdat" not in seen:
                return "no_frames", None
            return "boxes", pos+size
        pos += size
    if pos!=length or not {b"ftyp",b"moov",b"mdat"} <= seen:
        return "boxes", None
    return None


def probe(fp, ref, length, counts):
    if not length:
        return "empty", None
    start = fp.tell()
    buf = fp.read(min(512,length))
    if ref.endswith(".mp3"):
        if not (buf.startswith(b"ID3") or len(buf)>1 and buf[0]==255 and buf[1]&224==224):
            return "header", None
        expected = mp3_length(buf)
        if expected is not None:
            counts["mp3_with_length"] += 1
            if expected > length:
                return "short", expected
    elif ref.endswith(".mp4"):
        if buf[4:8]!=b"ftyp":
            return "header", None
        return video_boxes(fp,start,length)
    else:
        jpg = ref.endswith(".jpg")
        if not buf.startswith(b"\xff\xd8\xff" if jpg else b"\x89PNG\r\n\x1a\n"):
            return "header", None
        end = min(length,512)
        fp.seek(start+length-end)
        if (b"\xff\xd9" if jpg else b"IEND\xaeB\x60\x82") not in fp.read(end):
            return "end", None
    return None


def salvage(source, issues, directory):
    """Rewrap existing, decodable packets only. Originals remain in the full archive."""
    exe = shutil.which("ffmpeg")
    if not exe:
        try:
            import imageio_ffmpeg
            exe = imageio_ffmpeg.get_ffmpeg_exe()
        except (ImportError, RuntimeError):
            print("FFmpeg unavailable. Retaining originals without optional packet recovery.",flush=True)
            return []
    saved = []
    pending = directory / "recovered.partial"
    with tempfile.TemporaryDirectory(dir=directory) as scratch, zipfile.ZipFile(pending,"w") as z:
        for ref, result in issues.items():
            if result["issue"] not in {"short","boxes"}:
                continue
            ext=Path(ref).suffix
            media = Path(scratch) / ("input"+ext)
            out = Path(scratch) / ("output"+ext)
            data = source.read(ref)
            media.write_bytes(trim_incomplete_frame(data) if ext==".mp3" else data)
            opts = (["-map","0:v:0","-map","0:a?","-c","copy","-movflags","+faststart"] if ext==".mp4"
                    else ["-map","0:a:0","-c:a","copy","-write_xing","1","-id3v2_version","0"])
            base=[exe,"-nostdin","-hide_banner","-loglevel","error","-y"]
            result1=subprocess.run([*base,"-fflags","+discardcorrupt","-i",str(media),"-map_metadata","-1",
                                    *opts,str(out)],capture_output=True)
            if result1.returncode or not out.is_file() or out.stat().st_size<256:
                print("No complete packets:",ref,flush=True)
                continue
            # Verify by decoding to a null sink. Never write decoded audio or frames.
            result2=subprocess.run([*base,"-xerror","-i",str(out),"-f","null","-"],capture_output=True)
            if result2.returncode:
                print("Cannot validate recovered packets:",ref,flush=True)
                continue
            z.writestr(ref,out.read_bytes())
            saved.append(ref)
    with zipfile.ZipFile(pending) as archive:
        if archive.testzip():
            raise ValueError("Recovery archive CRC failed")
    pending.replace(directory / "recovered.zip")
    print("Rewrapped and validated:",len(saved),flush=True)
    return saved


def scan(source):
    issues, counts = {}, Counter()
    with source.root.open("rb") as fp:
        for ref in sorted(source.offsets, key=source.offsets.__getitem__):
            if not ref.endswith((".mp3",".mp4",".jpg",".png")):
                continue
            length = source.sizes[ref]
            counts[ref.rpartition(".")[2]] += 1
            source._seek(fp,ref)
            result = probe(fp,ref,length,counts)
            if result:
                reason, expected = result
                issues[ref] = {"size":length,"issue":reason,"expected":expected}
    return dict(counts),issues


def inspect(source, directory, recover=False):
    counts,issues = scan(source)
    directory.mkdir(exist_ok=True,parents=True)
    prior = directory / "media-health.json"
    saved = []
    if recover and issues:
        saved = salvage(source,issues,directory)
    elif prior.is_file() and (directory/"recovered.zip").is_file():
        previous = json.loads(prior.read_bytes())
        saved = [p for p in previous.get("recovered",()) if p in issues and previous["issues"].get(p)==issues[p]]
    report = {"counts":counts, "issues":issues, "recovered":saved}
    with (directory / "media-health.csv").open("w",encoding="utf-8-sig",newline="") as handle:
        out=csv.writer(handle)
        out.writerow(["素材","状态","原文件字节","声明字节","已保留可读片段"])
        for ref, item in issues.items():
            out.writerow([ref,LABELS[item["issue"]],item["size"],item["expected"],"是" if ref in saved else ""])
    (directory / "media-health.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print("Media:",dict(counts),"Issues:",dict(Counter(i["issue"] for i in issues.values())),flush=True)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive",type=Path,default=ROOT/"release"/PACKNAME)
    parser.add_argument("--out",type=Path,default=ROOT/"inventory")
    parser.add_argument("--recover",action="store_true",help="use FFmpeg to rewrap complete packets")
    args=parser.parse_args()
    if not args.archive.is_file():
        parser.error("Expected a ZIP64 companion archive")
    inspect(Assets(args.archive),args.out,args.recover)
