"""Plan, write and verify the optional portable companion archive. No external tools."""
from __future__ import annotations

import argparse
import csv
from collections import Counter
from pathlib import Path
import shutil
import time
import zipfile

from assets import Assets, LINKS, PACKNAME
from library import ART, art_path, MUSIC, ROOM
from expressions import ARCHIVE, Expressions, include_expressions

HERE = Path(__file__).resolve().parent
DEFAULT = HERE.parent / "resources" / "download"
OUTPUT = HERE / "release" / PACKNAME


def calculate(src: Assets):
    refs = {MUSIC, ROOM, *map(art_path, ART)}
    scripts = set()
    for path in src.sizes:
        if path.endswith(".txt"):
            scripts.add(path)
            refs.update(LINKS.findall(src.text(path)))
    used = scripts | (refs & src.sizes.keys())
    return used, sorted(src.sizes.keys() - used)


def plan(src, path, mode):
    used, extra = calculate(src)
    path.parent.mkdir(exist_ok=True, parents=True)
    with path.open("w", newline="", encoding="utf-8-sig") as fp:
        rows = csv.writer(fp)
        rows.writerow(["精简版排除项", "字节", "原因"])
        for ref in extra:
            rows.writerow([ref, src.sizes[ref], "空标记" if ref.endswith("/_nul") else "无直接引用"])
    print(f"All {len(src.sizes):,} files, {sum(src.sizes.values()):,} bytes. "
          f"Optional pruning: {len(extra)} files, {sum(src.sizes[p] for p in extra):,} bytes. "
          f"Plan: {path}", flush=True)
    if src.skipped:
        raise ValueError(f"Unrecognized source paths ({len(src.skipped)}); inspect before packing: {src.skipped[:4]}")
    return {k: v for k, v in src.sizes.items() if mode != "lean" or k in used}


def verify(archive, expected=None):
    src = Assets(archive)
    if src.has_expressions:
        faces=Expressions.for_game({art_path(art) for art in ART},archive)
        try:
            if not faces.index:
                raise ValueError("Could not verify expression data")
            print(f"Face strips: {len(faces.index)}",flush=True)
        finally:
            faces.close()
    if src.skipped or not src.sizes or expected is not None and expected != src.sizes:
        raise ValueError("Archive index or file sizes differ from plan")
    print("Checking every entry and CRC ...", flush=True)
    with zipfile.ZipFile(archive) as z:
        bad = z.testzip()
        if bad:
            raise ValueError(f"CRC failed: {bad}")
    print(f"Verified {len(src.sizes):,} files and {sum(src.sizes.values()):,} bytes. "
          f"{dict(Counter(Path(p).suffix for p in src.sizes))}", flush=True)


def build(root=DEFAULT, output=OUTPUT, mode="full", report=HERE / "inventory" / "prune.csv"):
    src = Assets(root)
    if src.packed or not src.sizes:
        raise ValueError("Expected a loose resources/download directory")
    files = plan(src, report, mode)
    if mode == "plan":
        return
    output.parent.mkdir(exist_ok=True, parents=True)
    if output.resolve().is_relative_to(src.root):
        raise ValueError("Write the archive outside the source tree")
    size = sum(files.values())
    include = root.resolve()==DEFAULT.resolve() and ARCHIVE.is_file()
    extra_bytes = ARCHIVE.stat().st_size if include else 0
    if shutil.disk_usage(output.parent).free < size + extra_bytes + 512 * len(files) + 1024 ** 2:
        raise OSError("Insufficient free space for atomic build")
    tmp = output.with_suffix(".partial")
    started = time.monotonic()
    progress = done = 0
    with zipfile.ZipFile(tmp, "w", allowZip64=True) as z:
        for index, (ref, length) in enumerate(files.items(), 1):
            info = zipfile.ZipInfo(ref)
            info.file_size = length
            with src.open(ref) as inp, z.open(info, "w") as out:
                shutil.copyfileobj(inp, out, 1024 * 1024)
            if info.file_size != length:
                raise OSError(f"Source changed during packing: {ref}")
            done += length
            if done >= progress:
                print(f"{100*done/max(1,size):5.1f}% | {index:,} / {len(files):,} | "
                      f"{time.monotonic() - started:.0f}s", flush=True)
                progress += 2_000_000_000
        if include:
            include_expressions(z)
    verify(tmp, files)
    tmp.replace(output)
    print(f"Ready: {output} | {time.monotonic()-started:.0f}s", flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=("full", "lean", "plan", "verify"), nargs="?", default="full")
    p.add_argument("--resources", type=Path, default=DEFAULT)
    p.add_argument("--out", type=Path)
    args = p.parse_args()
    dest = args.out or (HERE / "release-lean" / PACKNAME if args.mode == "lean" else OUTPUT)
    if args.mode == "verify":
        verify(dest)
    else:
        build(args.resources, dest, args.mode)
