"""Mount only the approved face strips. Never serve source crops or model files."""
from __future__ import annotations

import json
from io import BytesIO
import logging
from pathlib import Path
import struct
import sys
import zipfile

from library import ART, MOODS, art_path

FILENAME = "expressions.zip"
MEMBER = "reverie/"+FILENAME
MAX_BYTES = 96*1024*1024
HERE = Path(__file__).resolve().parent
ARCHIVE = HERE.parent/"expression-lab"/FILENAME


def inspect_strip(pack, art, row):
    if art not in ART or not isinstance(row, list) or len(row)!=4:
        raise ValueError("Unknown portrait")
    x,y,side,expressions = row
    if (any(type(v) is not int for v in (x,y,side)) or not 16<=side<=200 or
            min(x,y)<0 or max(x,y)+side>1200 or not isinstance(expressions,list) or
            not 1<=len(expressions)<=len(MOODS) or any(m not in MOODS for m in expressions)
            or len(set(expressions))!=len(expressions)):
        raise ValueError("Invalid portrait specification")
    info = pack.getinfo(art+".png")
    if info.file_size>4*1024*1024:
        raise ValueError("Oversized face strip")
    with pack.open(info) as f:
        header = f.read(26)
    if (len(header)!=26 or header[:8]!=b"\x89PNG\r\n\x1a\n" or header[12:16]!=b"IHDR" or
            struct.unpack(">IIBB",header[16:])!=(2*side*len(expressions),2*side,8,6)):
        raise ValueError("Expected a 2x RGBA face strip")
    return f"/faces/{art}-{info.CRC:08x}.png"


class Expressions:
    @classmethod
    def for_game(cls, media, resources):
        """Portable copies only consume the finished strips in the companion pack."""
        if resources.is_file():
            try:
                with zipfile.ZipFile(resources) as outer:
                    info=outer.getinfo(MEMBER)
                    if (info.compress_type!=zipfile.ZIP_STORED or info.file_size>MAX_BYTES
                            or info.flag_bits & 1):
                        raise ValueError("Unexpected expression pack format")
                    return cls(media,BytesIO(outer.read(info)))
            except KeyError:
                pass  # First-generation packs have no expression data.
            except (OSError,ValueError,RuntimeError,zipfile.BadZipFile) as exc:
                logging.warning("Could not open expression pack. %s",exc)
            return cls(media,None)
        # Source development can iterate directly on the local export.
        return cls(media,None if getattr(sys,"frozen",False) else ARCHIVE)

    def __init__(self, media, path=ARCHIVE, *, strict=False):
        self.index={}
        self.files={}
        self.pack=None
        if path is None or (isinstance(path, Path) and not path.is_file() and not strict):
            return
        try:
            if isinstance(path,Path) and path.stat().st_size>MAX_BYTES:
                raise ValueError("Oversized expression pack")
            self.pack=zipfile.ZipFile(path)
            if self.pack.getinfo("index.json").file_size>128*1024:
                raise ValueError("Oversized face index")
            data=json.loads(self.pack.read("index.json"))
            if (not isinstance(data,dict) or data.get("version")!=1 or
                    not isinstance(data.get("strips"),dict) or not data["strips"]):
                raise ValueError("Invalid face index")
            for art,row in data["strips"].items():
                if art not in ART or art_path(art) not in media:
                    if strict:
                        raise ValueError("Missing base portrait")
                    continue
                url=inspect_strip(self.pack,art,row)
                self.index[art]=[*row,url]
                self.files[url]=zipfile.Path(self.pack,art+".png")
            if strict:
                allowed={"index.json",*(art+".png" for art in self.index)}
                if len(self.pack.namelist())!=len(allowed) or set(self.pack.namelist())!=allowed or self.pack.testzip():
                    raise ValueError("Unexpected or damaged expression archive member")
        except (OSError, KeyError, ValueError, RuntimeError, zipfile.BadZipFile) as err:
            self.close()
            self.index.clear()
            self.files.clear()
            if strict:
                raise
            logging.warning("Expressions unavailable. Keeping original portraits. %s",err)

    def close(self):
        if self.pack is not None:
            self.pack.close()
            self.pack=None


def include_expressions(archive, export=ARCHIVE):
    """Append one validated asset to an unpublished ZIP64 during packaging."""
    with_pack = Expressions({art_path(art) for art in ART}, export, strict=True)
    try:
        if MEMBER in archive.namelist():
            raise ValueError("The staged archive already contains face strips")
        archive.write(export,MEMBER,compress_type=zipfile.ZIP_STORED)
        count = sum(len(v[3]) for v in with_pack.index.values())
        print(f"Packed {len(with_pack.index)} face strips and {count} expressions.",flush=True)
    finally:
        with_pack.close()
