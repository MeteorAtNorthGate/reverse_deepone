"""Single-user local game service. Python 3.10+, standard library only."""
from __future__ import annotations

import argparse
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading
from urllib.parse import urlsplit, parse_qs
import webbrowser
import zipfile

from assets import Assets, PACKNAME
from library import Library, interpret, inside
from scenes import SceneLibrary
from superres import Upscaler
from expressions import Expressions
from quest_voice import apply_reactions

BUNDLE = Path(__file__).resolve().parent
APP = Path(sys.executable).parent if getattr(sys, "frozen", False) else BUNDLE
SAVE_ROOT = APP.parent if APP.name == "release" and (APP.parent/"server.py").is_file() else APP
ASSETS = APP.parent / "resources" / "download"
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
         ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".mp3": "audio/mpeg",
         ".mp4": "video/mp4"}
MAX_SAVE = 2 * 1024 * 1024


def asset_location():
    for candidate in (APP / PACKNAME, APP / "resources/download",
                      ASSETS, SAVE_ROOT.parent / "resources/download"):
        if candidate.exists():
            return candidate
    return APP / PACKNAME


def byte_range(value, size):
    """A single inclusive HTTP byte range, including suffix and open-end forms."""
    if not value:
        return 0, size - 1
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", value.strip())
    if not match or not any(match.groups()) or not size:
        raise ValueError("Invalid range")
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last), size-1) if last else size-1
    else:
        start, end = max(0, size-int(last)), size-1
    if not 0 <= start <= end < size:
        raise ValueError("Unsatisfiable range")
    return start, end


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


class Saves:
    def __init__(self, directory: Path):
        self.directory = directory
        self.path = directory / "save.json"
        self.lock = threading.Lock()

    def load(self):
        if not self.path.exists():
            return {"revision": 0, "state": None}
        return json.loads(self.path.read_bytes())

    def put(self, rev, state):
        if type(rev) is not int or not isinstance(state, dict) or state.get("version") != 1:
            raise ValueError("bad save")
        with self.lock:
            if self.load()["revision"] != rev:
                return None
            self.directory.mkdir(parents=True, exist_ok=True)
            data = encode({"revision": rev + 1, "state": state})
            pending = self.path.with_suffix(".tmp")
            pending.write_bytes(data)
            if self.path.exists():
                backup = self.directory / "previous.tmp"
                backup.write_bytes(self.path.read_bytes())
                os.replace(backup, self.directory / "previous.json")
            os.replace(pending, self.path)
            return rev + 1


class GameServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 24

    def __init__(self, port, library, directory, web=BUNDLE / "web", resources=None):
        self.library = library
        self.upscaler = Upscaler(library.media)
        self.resources = resources or (library.root if isinstance(library.root, Path) else asset_location())
        self.scene_lock = threading.Lock()
        self._scenes = None
        self.saves = Saves(directory)
        self.letter = None
        custom = APP / "birthday.txt"
        if custom.is_file() and custom.stat().st_size <= 4096:
            self.letter = custom.read_text(encoding="utf-8-sig", errors="replace").strip()[:160]
        self.files = {"/" + p.relative_to(web).as_posix(): p
                      for p in web.rglob("*") if p.is_file() and p.suffix in TYPES
                      and inside(web.resolve(), p)}
        self.files.update({"/media/" + k: v for k, v in library.media.items()})
        self.expressions = Expressions.for_game(library.media,self.resources)
        self.files.update(self.expressions.files)
        self.voices = {}
        voice_index = web / "voices/index.json"
        if voice_index.is_file() and inside(web.resolve(), voice_index):
            try:
                self.voices = json.loads(voice_index.read_bytes())
            except (OSError, ValueError):
                pass  # Optional home dialogue must not prevent a save from loading.
        self.main_stories = {key for group in library.chapters.values() for key in group}
        self.reactions = {}
        cue_index = web / "reactions/index.json"
        if cue_index.is_file() and inside(web.resolve(), cue_index):
            try:
                bank = json.loads(cue_index.read_bytes())
                if isinstance(bank, dict) and all(isinstance(v, dict) for v in bank.values()):
                    self.reactions = bank
            except (OSError, ValueError):
                pass
        self.score = {name[7:-4] for name in self.files
                      if name.startswith("/score/") and name.endswith(".mp3")}
        self.backdrops = {name[10:-4] for name in self.files
                          if name.startswith("/chapters/") and name.endswith(".png")}
        self.catalog = encode(library.cards)
        super().__init__(("127.0.0.1", port), Handler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.url = "http://" + self.host

    def server_close(self):
        super().server_close()
        self.upscaler.close()
        self.expressions.close()

    @property
    def scenes(self):
        # The main campaign can start without waiting for the large optional pack.
        with self.scene_lock:
            if self._scenes is None:
                scenes = SceneLibrary(Assets(self.resources))
                self.scene_catalog = encode({"cards": scenes.cards, "stats": scenes.stats})
                self._scenes = scenes
            return self._scenes


class Handler(BaseHTTPRequestHandler):
    server: GameServer

    def log_message(self, *args):
        pass

    def reply(self, data, status=200, mime="application/json; charset=utf-8", cache=False):
        if not isinstance(data, bytes):
            data = encode(data)
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "private, max-age=3600" if cache else "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            self.wfile.write(data)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass

    def allowed(self):
        return (self.headers.get("Host") == self.server.host and
                self.headers.get("Origin", self.server.url) == self.server.url)

    def stream(self, ref, playback=False):
        scenes = self.server.scenes
        if ref not in scenes.media:
            return self.reply({"error": "not found"}, 404)
        source = scenes.recovery if playback and ref in scenes.recovered else scenes.source
        return self.stream_bytes(ref, source.sizes[ref], lambda start: source.open(ref, start))

    def stream_bytes(self, ref, size, open_at, cache=False):
        """Stream a selected portion of a scene or a bundled music track."""
        request_range = self.headers.get("Range")
        try:
            start, end = byte_range(request_range, size)
        except ValueError:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        with open_at(start) as fp:
            self.send_response(206 if request_range else 200)
            self.send_header("Content-Type", TYPES[Path(ref).suffix])
            self.send_header("Accept-Ranges", "bytes")
            if request_range:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            remaining = end - start + 1
            self.send_header("Content-Length", str(remaining))
            self.send_header("Cache-Control", "private, max-age=3600" if cache else "private, no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()
            if self.command != "HEAD":
                try:
                    while remaining:
                        block = fp.read(min(256 * 1024, remaining))
                        if not block:
                            break
                        self.wfile.write(block)
                        remaining -= len(block)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    pass  # Browser scrubbing and switching lines cancel in-flight reads.

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.allowed():
            return self.reply({"error": "local only"}, 403)
        url = urlsplit(self.path)
        route = url.path if url.path != "/" else "/index.html"
        lib = self.server.library
        try:
            if route == "/api/game":
                return self.reply({"manifest": lib.manifest(), "letter": self.server.letter,
                                   "expressions": self.server.expressions.index,
                                   "voices": self.server.voices,
                                   "score": sorted(self.server.score),
                                   "backdrops": sorted(self.server.backdrops),
                                   **self.server.saves.load()})
            if route == "/api/catalog":
                return self.reply(self.server.catalog)
            if match := re.fullmatch(r"/upscale/([0-9]{6})\.png", route):
                code = match[1]
                if code not in self.server.upscaler.files:
                    return self.reply({"error":"not found"},404)
                result = self.server.upscaler.picture(code)
                if result is None:
                    return self.reply({"error":"Anime4K 未启用或暂时不可用"},503)
                return self.reply(result,mime="image/png",cache=True)
            if route == "/api/scenes":
                _ = self.server.scenes
                return self.reply(self.server.scene_catalog)
            if route == "/api/assets":
                return self.reply(self.server.scenes.listing())
            if route == "/api/related":
                ref = parse_qs(url.query, max_num_fields=1).get("path", [""])[0]
                scenes = self.server.scenes
                if ref not in scenes.media:
                    return self.reply({"error": "not found"}, 404)
                return self.reply([key for key, refs in scenes.by_id.items() if ref in refs])
            if route.startswith("/scene-media/"):
                return self.stream(route.removeprefix("/scene-media/"))
            if route.startswith("/play-media/"):
                return self.stream(route.removeprefix("/play-media/"), playback=True)
            if route == "/api/story":
                query = parse_qs(url.query, max_num_fields=3)
                key = query.get("id", [""])[0]
                answers = [int(x) for x in query.get("answers", [""])[0].split(",") if x]
                if key.startswith("scene/") and key in self.server.scenes.scripts:
                    return self.reply(self.server.scenes.read(key, answers))
                entry = lib.scripts.get(key)
                if entry:
                    result = interpret(entry.read(), answers, lib.media)
                    if key in self.server.main_stories:
                        apply_reactions(key, result["frames"], self.server.reactions)
                    return self.reply(result)
            path = self.server.files.get(route)
            if path:
                if route.startswith("/score/") and path.suffix == ".mp3":
                    def open_at(start):
                        fp = path.open("rb")
                        fp.seek(start)
                        return fp
                    return self.stream_bytes(route, path.stat().st_size, open_at, cache=True)
                return self.reply(path.read_bytes(), mime=TYPES[path.suffix],
                                  cache=path.suffix in {".png", ".jpg", ".mp3"})
        except (OSError, ValueError, KeyError, zipfile.BadZipFile):
            return self.reply({"error": "无法读取资源或存档，请检查文件。"}, 500)
        self.reply({"error": "not found"}, 404)

    def do_POST(self):
        if not self.allowed() or self.headers.get("X-Game") != "reverie":
            return self.reply({"error": "local only"}, 403)
        if self.path not in ("/api/save","/api/upscale"):
            return self.reply({"error": "not found"}, 404)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= (128 if self.path=="/api/upscale" else MAX_SAVE):
                return self.reply({"error": "invalid size"}, 413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError()
            if self.path=="/api/upscale":
                if type(data.get("enabled")) is not bool:
                    return self.reply({"error":"Invalid upscale option"},400)
                return self.reply(self.server.upscaler.configure(data["enabled"]))
            rev = self.server.saves.put(data["revision"], data["state"])
            if rev is None:
                return self.reply({"error": "另一个窗口已更新存档。请导出当前进度或刷新页面。"}, 409)
            self.reply({"revision": rev})
        except (ValueError, KeyError, RecursionError):
            self.reply({"error": "存档格式错误。"}, 400)
        except OSError:
            self.reply({"error": "无法保存进度，请确认 local 目录可以写入。"}, 500)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8731)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--resources", type=Path)
    parser.add_argument("--assets", type=Path, help="Media pack ZIP or an alternate download folder")
    parser.add_argument("--save-dir", type=Path, default=SAVE_ROOT / "local")
    args = parser.parse_args()
    print("Loading the local story library ...", flush=True)
    pack = BUNDLE / "stories.zip"
    if pack.is_file() and not args.resources:
        lib = Library.packed(pack)
    else:
        lib = Library(args.resources or ASSETS)
    if not lib.chapters:
        parser.error(f"No story scripts in {args.resources or ASSETS}. Expected ../resources/download/adv/text/quest")
    if lib.cards is None:
        lib.build_catalog()
    try:
        server = GameServer(args.port, lib, args.save_dir, resources=args.assets or args.resources or asset_location())
    except OSError:
        parser.error(f"Port {args.port} busy. Close the other game window or use --port 0.")
    with server:
        print(f"{len(lib.cards)} episodes | {server.url}\nKeep this window open. Ctrl+C to exit.", flush=True)
        if not args.no_browser:
            webbrowser.open(server.url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
