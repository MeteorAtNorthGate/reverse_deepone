"""Optional, offline Anime4K portrait service. All GPU work is serialized here."""
from __future__ import annotations

from collections import OrderedDict
import ctypes as c
from io import BytesIO
import logging
import os
from pathlib import Path
import sys
import threading

from library import ART, art_path

CACHE_LIMIT = 32*1024*1024


def candidates():
    """Common cuDNN runtime locations. Do not load DLLs from the working directory."""
    env = os.environ
    for key in ("CUDNN_PATH","CUDNN_ROOT","CUDA_PATH"):
        if env.get(key):
            root = Path(env[key])
            yield root
            yield root/"bin"
            yield root/"bin"/"x64"
            yield from root.glob("bin/*/x64")
    for part in env.get("PATH","").split(os.pathsep):
        folder = Path(part.strip('"'))
        if folder.is_absolute() and not str(folder).startswith("\\\\"):
            yield folder
    packages = Path(sys.prefix)/"Lib/site-packages"
    yield packages/"torch/lib"
    yield packages/"nvidia/cudnn/bin"
    root = Path(env.get("ProgramFiles",r"C:\Program Files"))
    for pattern in ("NVIDIA/CUDNN/v*/bin/*/x64","NVIDIA/CUDNN/v*/bin",
                    "NVIDIA GPU Computing Toolkit/CUDA/v*/bin"):
        yield from root.glob(pattern)


def windows_version(path):
    """Read the Windows file-version resource without executing a third-party DLL."""
    api = c.WinDLL("version.dll",winmode=0x800)
    ptr, num, text = c.c_void_p, c.c_uint32, c.c_wchar_p
    api.GetFileVersionInfoSizeW.argtypes = [text,ptr]
    api.GetFileVersionInfoSizeW.restype = num
    api.GetFileVersionInfoW.argtypes = [text,num,num,ptr]
    api.VerQueryValueW.argtypes = [ptr,text,ptr,ptr]
    length = api.GetFileVersionInfoSizeW(str(path),None)
    if not 0<length<=4*1024*1024:
        return None
    data, fixed, size = c.create_string_buffer(length),c.POINTER(num)(),num()
    if (api.GetFileVersionInfoW(str(path),0,length,data)
            and api.VerQueryValueW(data,"\\",c.byref(fixed),c.byref(size))
            and size.value>=16 and fixed[0]==0xfeef04bd):
        return f"{fixed[2]>>16}.{fixed[2]&65535}.{fixed[3]>>16}"
    return None


def probe_cudnn():
    """cuDNN is reported for diagnostics. The Magpie effect itself uses Direct3D."""
    if sys.platform!="win32":
        return None
    try:
        folders = tuple(dict.fromkeys(candidates()))
        for major in (10,9,8,7):
            for folder in folders:
                f = folder / f"cudnn64_{major}.dll"
                try:
                    if f.is_file() and (version:=windows_version(f)):
                        return version
                except OSError:
                    continue
    except OSError:
        pass
    return None


class Upscaler:
    def __init__(self, media, *, gpu_factory=None, probe=probe_cudnn):
        self.files = {code:media[art_path(code)] for code in ART if art_path(code) in media}
        self._lock = threading.Lock()
        self._cache = OrderedDict()
        self._gpu = None
        self._factory = gpu_factory
        self._probe = probe
        self._cudnn = None

    def _release(self):
        if self._gpu:
            self._gpu.close()
            self._gpu = None

    def close(self):
        with self._lock:
            self._release()
            self._cache.clear()

    def configure(self, enabled):
        with self._lock:
            if not enabled:
                self._release()
                self._cache.clear()
                return {"ready":False,"backend":"smooth"}
            self._cudnn = self._probe()
            try:
                if self._gpu is None:
                    # Import optional runtime components only on an explicit opt-in.
                    from PIL import Image
                    from .d3d11 import GPU
                    self._gpu = (self._factory or GPU)()
                    check = self._gpu.render(1,1,b"\x30\x80\xc0\xff")
                    if len(check)!=16 or min(check[3::4])!=255:
                        raise OSError("GPU readback failed")
            except (OSError,ImportError,ValueError,AttributeError,MemoryError) as exc:
                self._release()
                logging.warning("Anime4K initialization failed: %s",exc)
                return {"ready":False,"backend":"smooth","cudnn":self._cudnn}
            return {"ready":True,"backend":"Direct3D 11","adapter":getattr(self._gpu,"name",""),
                    "cudnn":self._cudnn,"scale":2}

    def picture(self,code):
        if code not in self.files:
            raise KeyError(code)
        with self._lock:
            if self._gpu is None:
                return None
            if code in self._cache:
                self._cache.move_to_end(code)
                return self._cache[code]
            from PIL import Image
            try:
                with Image.open(BytesIO(self.files[code].read_bytes()),formats=["PNG"]) as im:
                    w,h=im.size
                    if w>2048 or h>2048:
                        raise ValueError("Unexpected portrait size")
                    pixels=im.convert("RGBA").tobytes()
                rgba=self._gpu.render(w,h,pixels)
                output=BytesIO()
                with Image.frombytes("RGBA",(2*w,2*h),rgba) as up:
                    up.save(output,"PNG",compress_level=1)
                png=output.getvalue()
            except (OSError,ValueError,MemoryError) as exc:
                logging.warning("Anime4K rendering failed for %s: %s",code,exc)
                self._release()
                return None
            self._cache[code]=png
            while sum(map(len,self._cache.values()))>CACHE_LIMIT:
                self._cache.popitem(last=False)
            return png
