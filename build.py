"""Build the portable Windows executable and optional ZIP64 media archive."""
import argparse
from pathlib import Path
import os
import subprocess
import sys
import zipfile

from library import Library
from assets import Assets, PACKNAME
from media_health import inspect
from pack_assets import build as build_assets
from server import ASSETS, BUNDLE, encode

BUILD = BUNDLE / "build"
OUTPUT = BUNDLE / "release"


def pack_resources(library, path):
    if library.cards is None:
        library.build_catalog()
    index = {"chapters": library.chapters, "cards": library.cards, "media": list(library.media)}
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        archive.writestr("index.json", encode(index))
        for entry in library.scripts.values():
            archive.writestr("story/" + entry.key + ".txt", entry.path.read_bytes())
        for ref, file in library.media.items():
            archive.writestr(ref, file.read_bytes(), compress_type=zipfile.ZIP_STORED)
    bundled = Library.packed(path)
    assert bundled.manifest() == library.manifest()
    assert all(s.read() == library.scripts[key].read() for key,s in bundled.scripts.items())
    assert all(p.read_bytes() == library.media[key].read_bytes() for key,p in bundled.media.items())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("full", "lean", "code", "plan"), default="full",
                        help="full by default; code refreshes only the EXE, plan writes the optional prune list")
    parser.add_argument("--stage",action="store_true",
                        help="with --mode code, write to build/staged without touching a running game")
    args = parser.parse_args()
    output = BUNDLE / "release-lean" if args.mode == "lean" else OUTPUT
    if args.stage:
        if args.mode!="code":
            parser.error("--stage requires --mode code")
        output = BUILD / "staged"
    if args.mode == "plan":
        build_assets(mode="plan")
        return
    BUILD.mkdir(exist_ok=True)
    try:
        from PIL import Image
    except ImportError:
        raise SystemExit("Install Pillow before building the Anime4K-enabled executable.")
    lib = Library(ASSETS)
    if not lib.chapters:
        raise SystemExit("Source files missing")
    if args.mode != "code":
        build_assets(ASSETS, output / PACKNAME, args.mode)
        inspect(Assets(output / PACKNAME), BUNDLE / "inventory", recover=True)
    bundle = BUILD / "stories.zip"
    pack_resources(lib, bundle)
    print(f"Verified {len(lib.scripts)} stories and {len(lib.media)} media files.", flush=True)
    data = [bundle, BUNDLE / "web"]
    opts = [arg for p in data for arg in ("--add-data", str(p)+os.pathsep+("web" if p.is_dir() else "."))]
    for name in ("denoise_l.json","LICENSE-Anime4K.txt"):
        opts.extend(["--add-data", str(BUNDLE/"superres"/name)+os.pathsep+"superres"])
    health = BUNDLE / "inventory" / "media-health.json"
    if health.is_file():
        opts.extend(["--add-data", str(health)+os.pathsep+"inventory"])
        recovered = health.with_name("recovered.zip")
        if recovered.is_file():
            opts.extend(["--add-data", str(recovered)+os.pathsep+"inventory"])
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile",
                    "--name", "Reverie", "--noupx", "--log-level", "WARN",
                    "--exclude-module", "numpy", "--exclude-module", "tkinter",
                    "--distpath", str(output), "--specpath", str(BUILD),
                    "--workpath", str(BUILD / "work"), *opts, str(BUNDLE / "server.py")],
                   cwd=BUNDLE, env={**os.environ, "PYINSTALLER_CONFIG_DIR":str(BUILD/"cache")},check=True)


if __name__ == "__main__":
    main()
