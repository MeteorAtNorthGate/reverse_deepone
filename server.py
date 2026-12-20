"""Single-user local game service. Python 3.10+, standard library only."""
from __future__ import annotations

import argparse
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading
from urllib.parse import urlsplit, parse_qs
import webbrowser

from library import Library, interpret, inside

BUNDLE = Path(__file__).resolve().parent
APP = Path(sys.executable).parent if getattr(sys, "frozen", False) else BUNDLE
SAVE_ROOT = APP.parent if APP.name == "release" and (APP.parent/"server.py").is_file() else APP
ASSETS = APP.parent / "resources" / "download"
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
         ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".mp3": "audio/mpeg"}
MAX_SAVE = 2 * 1024 * 1024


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

    def __init__(self, port, library, directory, web=BUNDLE / "web"):
        self.library = library
        self.saves = Saves(directory)
        self.letter = None
        custom = APP / "birthday.txt"
        if custom.is_file() and custom.stat().st_size <= 4096:
            self.letter = custom.read_text(encoding="utf-8-sig", errors="replace").strip()[:160]
        self.files = {"/" + p.relative_to(web).as_posix(): p
                      for p in web.rglob("*") if p.is_file() and p.suffix in TYPES
                      and inside(web.resolve(), p)}
        self.files.update({"/media/" + k: v for k, v in library.media.items()})
        self.catalog = encode(library.cards)
        super().__init__(("127.0.0.1", port), Handler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.url = "http://" + self.host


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
        try:
            self.wfile.write(data)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass

    def allowed(self):
        return (self.headers.get("Host") == self.server.host and
                self.headers.get("Origin", self.server.url) == self.server.url)

    def do_GET(self):
        if not self.allowed():
            return self.reply({"error": "local only"}, 403)
        url = urlsplit(self.path)
        route = url.path if url.path != "/" else "/index.html"
        lib = self.server.library
        try:
            if route == "/api/game":
                return self.reply({"manifest": lib.manifest(), "letter": self.server.letter,
                                   **self.server.saves.load()})
            if route == "/api/catalog":
                return self.reply(self.server.catalog)
            if route == "/api/story":
                query = parse_qs(url.query, max_num_fields=3)
                entry = lib.scripts.get(query.get("id", [""])[0])
                if entry:
                    answers = [int(x) for x in query.get("answers", [""])[0].split(",") if x]
                    return self.reply(interpret(entry.read(), answers, lib.media))
            path = self.server.files.get(route)
            if path:
                return self.reply(path.read_bytes(), mime=TYPES[path.suffix],
                                  cache=path.suffix in {".png", ".jpg", ".mp3"})
        except (OSError, ValueError, KeyError):
            return self.reply({"error": "无法读取资源或存档，请检查文件。"}, 500)
        self.reply({"error": "not found"}, 404)

    def do_POST(self):
        if not self.allowed() or self.headers.get("X-Game") != "reverie":
            return self.reply({"error": "local only"}, 403)
        if self.path != "/api/save":
            return self.reply({"error": "not found"}, 404)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= MAX_SAVE:
                return self.reply({"error": "invalid size"}, 413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError()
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
        server = GameServer(args.port, lib, args.save_dir)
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
