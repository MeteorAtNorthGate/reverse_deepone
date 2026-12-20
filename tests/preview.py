"""Run local visual fixtures without touching the player's save."""
import sys
import threading
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from server import ASSETS, GameServer, Handler
from library import Library
from superres import Upscaler
from media_fixture import populate, pack


class PreviewHandler(Handler):
    def do_GET(self):
        if self.allowed() and self.path == "/test-clock.png":
            self.server.finished.wait(22)
            self.reply(b"",204)
            return
        if self.allowed() and self.path == "/test.html":
            self.server.finished.clear()
            html = self.server.files["/index.html"].read_text("utf-8")
            html = html.replace("</body>", '<img hidden src="/test-clock.png"><script type="module" src="/steps.mjs"></script></body>')
            return self.reply(html.encode(), mime="text/html; charset=utf-8")
        super().do_GET()

    def do_POST(self):
        if self.allowed() and self.path == "/report":
            data=json.loads(self.rfile.read(min(500,int(self.headers["Content-Length"]))))
            key = re.sub("[^a-zA-Z0-9_-]", "_", data["key"])[:80]
            value = data["report"][:350]
            (ROOT / ".test" / (key+".txt")).write_text(value,encoding="utf8")
            self.server.finished.set()
            return self.reply({"ok":True})
        super().do_POST()


if __name__ == "__main__":
    (ROOT / ".test").mkdir(exist_ok=True)
    bundle = ROOT / "build/stories.zip"
    lib = Library.packed(bundle) if bundle.exists() else Library(ASSETS)
    if lib.cards is None:
        lib.build_catalog()
    with TemporaryDirectory(dir=ROOT / ".test") as temp, GameServer(18731, lib, Path(temp), resources=ASSETS) as server:
        if "--no-gpu" in sys.argv:
            def unavailable():
                raise OSError("Test adapter unavailable")
            server.upscaler = Upscaler(lib.media,gpu_factory=unavailable)
        if "--fixtures" in sys.argv:
            root = Path(temp) / "source"
            populate(root, ASSETS)
            server.resources = pack(root, Path(temp) / "fixture.zip")
        elif "--packed" in sys.argv:
            server.resources = ROOT / "release/Reverie.assets.zip"
        server.RequestHandlerClass = PreviewHandler
        server.finished = threading.Event()
        server.files['/steps.mjs'] = Path(__file__).with_name("steps.mjs")
        print(f"Fixtures at {server.url}/test.html#quest", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
