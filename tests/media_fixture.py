"""Neutral generated test media for the reader. No real extended scenes are opened."""
from pathlib import Path
import shutil
import subprocess
import zipfile

from library import ROOM

STORY = "adv/text/character/1001/adultr/10010705.txt"
KEY = "scene/zh/character/1001/adultr/10010705"
JP = STORY.replace("/text/", "/text---日文20251102/")
OLD = STORY.replace(".txt", "_old.txt")
STILL = "character/100107/adv/image/101.jpg"
LOOSE = "character/100107/adv/oldimage/111.jpg"
VOICE = "adv/voice/character/1001/adu100107_01_01.mp3"
A = "character/100107/adv/anm/100107_01.mp4"
B = "character/100107/adv/anm/100107_02.mp4"
SCRIPT = f"""bg,download/{STILL},0.1,255
name,测试员
playvoice,1,download/{VOICE}
msg,1,码头边的灯都亮了。我们出发吧。
clickwait
movie,download/{A}:download/{B},mov4:mov4,1
msg,1,两段画面按文件顺序播放。
clickwait
msg,1,翻页时播放进度保持不变。
clickwait
movieoff,mov4
bg,download/{STILL}
select,选项1　返回,选项2　继续
if,select_===_1
msg,1,已经回到码头。
elseif,select_===_2
msg,1,当前航线已记录。
endif
clickwait"""


def populate(directory: Path, real_media: Path | None = None):
    def write(ref, data):
        dest = directory / ref
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data if isinstance(data, bytes) else data.encode("utf-8"))
    write(STORY, SCRIPT)
    write(OLD, SCRIPT.replace("测试员", "旧版"))
    write(JP, SCRIPT.replace("测试员", "記録係"))
    for i in range(11):
        write(f"adv/text/cabin/adultr/{600001+i}.txt", f"bg,download/{STILL}\nname,航海员\nmsg,0,测试记录 {i}")
    write("adv/text/room/adultw/50001.txt", "bg,download/character/100107/adv/image/999.jpg\nmsg,0,文字可读")
    for ref in (STILL, LOOSE, A, B, VOICE):
        write(ref, bytes(range(256))*20)
    if real_media is not None:
        for ref in (STILL, LOOSE):
            shutil.copyfile(real_media / ROOM, directory / ref)
        exe = shutil.which("ffmpeg")
        if not exe:
            import imageio_ffmpeg
            exe = imageio_ffmpeg.get_ffmpeg_exe()

        def generate(ref, spec, *options):
            subprocess.run([exe, "-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                            spec, *options, str(directory / ref)], check=True)

        generate(A, "color=c=0x19405e:s=640x360:r=24:d=1.5", "-c:v", "libx264", "-pix_fmt", "yuv420p")
        generate(B, "color=c=0x345671:s=640x360:r=24:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p")
        generate(VOICE, "sine=frequency=220:duration=3", "-filter:a", "volume=0.02", "-c:a", "libmp3lame")


def pack(src, path):
    with zipfile.ZipFile(path, "w") as z:
        for f in src.rglob("*"):
            if f.is_file():
                z.write(f, f.relative_to(src).as_posix())
    return path
