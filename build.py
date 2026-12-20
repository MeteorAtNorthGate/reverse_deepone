"""Build a one-file Windows release from a strict subset of local resources."""
from pathlib import Path
import os
import subprocess
import sys
import zipfile

from library import Library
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
    BUILD.mkdir(exist_ok=True)
    lib = Library(ASSETS)
    if not lib.chapters:
        raise SystemExit("Source files missing")
    bundle = BUILD / "stories.zip"
    pack_resources(lib, bundle)
    print(f"Verified {len(lib.scripts)} stories and {len(lib.media)} media files.", flush=True)
    data = [bundle, BUNDLE / "web"]
    opts = [arg for p in data for arg in ("--add-data", str(p)+os.pathsep+("web" if p.is_dir() else "."))]
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile",
                    "--name", "Reverie", "--noupx", "--log-level", "WARN",
                    "--distpath", str(OUTPUT), "--specpath", str(BUILD),
                    "--workpath", str(BUILD / "work"), *opts, str(BUNDLE / "server.py")],
                   cwd=BUNDLE, env={**os.environ, "PYINSTALLER_CONFIG_DIR":str(BUILD/"cache")},check=True)


if __name__ == "__main__":
    main()
