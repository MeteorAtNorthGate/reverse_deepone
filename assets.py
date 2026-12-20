"""Read exactly the supported resource tree, loose or stored in a portable ZIP64."""
from __future__ import annotations

from contextlib import contextmanager
import os
from pathlib import Path
import re
import struct
import zipfile

from library import inside, ROOM, MUSIC, VOICE
from expressions import MEMBER, MAX_BYTES

PACKNAME = "Reverie.assets.zip"
SCENE = re.compile(r"adv/(text|text---日文\d+)/"
                   r"((?:character|other)/\d+|cabin|room|tutorial|gacha)/(adultr|adultw)/(\d+(?:_old)?)\.txt")
BASE = re.compile(r"adv/text/(?:(?:event|quest)/\d+|character/\d+/extra|memorial|room)/\d+(?:_CN)?\.txt")
IMAGE = re.compile(r"character/\d+/(?:\d+/)?adv/(?:image|oldimage)/[\d_]+\.(?:png|jpg)")
MOVIE = re.compile(r"character/\d+/adv/anm/[\d_]+(?:blackout)?\.mp4")
MARKER = re.compile(r"adv/text---日文\d+/_nul")
LINKS = re.compile(r"download/([\w./-]+?\.(?:mp4|mp3|jpg|png))")


def supported(ref):
    return (ref in (ROOM, MUSIC) or any(rx.fullmatch(ref) for rx in
            (VOICE, IMAGE, MOVIE, BASE, SCENE, MARKER)))


def files_at(root: Path):
    """Use directory metadata, without following nested junctions or symbolic links."""
    def scan(folder, prefix):
        with os.scandir(folder) as entries:
            for e in sorted(entries, key=lambda item: item.name):
                if e.is_symlink() or getattr(e, "is_junction", lambda: False)():
                    continue
                ref = prefix + e.name
                if e.is_dir(follow_symlinks=False):
                    if os.name == "nt" and not hasattr(e, "is_junction") and not inside(root, Path(e.path)):
                        continue
                    yield from scan(e.path, ref + "/")
                elif e.is_file(follow_symlinks=False):
                    yield ref, e.stat(follow_symlinks=False).st_size
    yield from scan(root, "")


class Assets:
    """An immutable path index. Requests never open paths supplied directly by a client."""

    def __init__(self, root: Path):
        self.root = root.resolve()
        self.packed = self.root.is_file()
        self.sizes = {}
        self.offsets = {}
        self.skipped = []
        self.has_expressions = False
        if self.packed:
            with zipfile.ZipFile(self.root) as z:
                for entry in z.infolist():
                    ref = entry.filename
                    if ref==MEMBER:
                        if (self.has_expressions or entry.compress_type!=zipfile.ZIP_STORED or
                                entry.file_size>MAX_BYTES or entry.flag_bits&1):
                            raise ValueError("Invalid expression pack")
                        self.has_expressions=True
                        continue  # Internal overlays are outside the original media library.
                    if not supported(ref):
                        self.skipped.append(ref)
                        continue
                    if (ref in self.sizes or entry.compress_type != zipfile.ZIP_STORED
                            or entry.flag_bits & 1 or entry.compress_size != entry.file_size):
                        raise ValueError(f"Unsupported archive member: {ref}")
                    self.sizes[ref] = entry.file_size
                    self.offsets[ref] = entry.header_offset
                self.end = z.start_dir
        elif self.root.is_dir():
            for ref, size in files_at(self.root):
                if supported(ref):
                    self.sizes[ref] = size
                else:
                    self.skipped.append(ref)

    def _seek(self, fp, ref, start=0):
        fp.seek(self.offsets[ref])
        header = fp.read(30)
        if len(header) != 30 or header[:4] != b"PK\x03\x04":
            raise ValueError("Invalid ZIP local header")
        name_len, extra_len = struct.unpack_from("<HH", header, 26)
        if fp.read(name_len) != ref.encode("utf-8") or fp.tell() + extra_len + self.sizes[ref] > self.end:
            raise ValueError("Invalid ZIP entry")
        fp.seek(extra_len + start, 1)

    def scripts(self):
        """Use one buffered, ordered pass over the text section of a large pack."""
        if not self.packed:
            for ref in self.sizes:
                if match := SCENE.fullmatch(ref):
                    yield ref, match.groups(), self.text(ref)
            return
        with self.root.open("rb", buffering=1024*1024) as fp:
            for ref in sorted(self.offsets, key=self.offsets.__getitem__):
                if match := SCENE.fullmatch(ref):
                    self._seek(fp, ref)
                    data = fp.read(self.sizes[ref])
                    if len(data) != self.sizes[ref]:
                        raise OSError("Short script read")
                    yield ref, match.groups(), data.decode("utf-8-sig", errors="replace")

    @contextmanager
    def open(self, ref: str, start=0):
        """Seek in stored entries in constant time even for tail requests on large MP4s.

        Consumers must read no more than sizes[ref] - start bytes. Each request
        has its own handle so different playback positions never race.
        """
        size = self.sizes[ref]
        if not 0 <= start <= size:
            raise ValueError("Invalid asset offset")
        if self.packed:
            with self.root.open("rb") as fp:
                self._seek(fp, ref, start)
                yield fp
        else:
            path = self.root / ref
            if not inside(self.root, path):
                raise KeyError(ref)
            with path.open("rb") as fp:
                fp.seek(start)
                yield fp

    def read(self, ref):
        with self.open(ref) as fp:
            data = fp.read(self.sizes[ref])
        if len(data) != self.sizes[ref]:
            raise OSError("Short asset read")
        return data

    def text(self, ref):
        return self.read(ref).decode("utf-8-sig", errors="replace")
