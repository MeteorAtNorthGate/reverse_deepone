"""单存档本地 HTTP 服务。仅依赖 Python 标准库。"""

import argparse
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3

from rules import InvalidAction, apply_action, new_game, snapshot


class Conflict(Exception):
    pass


class Save:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS game (id INTEGER PRIMARY KEY, data TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS receipts "
                       "(id TEXT PRIMARY KEY, command TEXT, response TEXT)")
            db.execute("INSERT OR IGNORE INTO game VALUES (1, ?)", (json.dumps(new_game()),))

    @staticmethod
    def _read(db):
        return json.loads(db.execute("SELECT data FROM game WHERE id = 1").fetchone()[0])

    def read(self):
        with closing(sqlite3.connect(self.path)) as db:
            return snapshot(self._read(db))

    def submit(self, command):
        if (not isinstance(command, dict)
                or set(command) != {"id", "revision", "action", "value"}
                or not isinstance(command["id"], str)
                or not 1 <= len(command["id"].strip()) <= 100
                or type(command["revision"]) is not int
                or not isinstance(command["action"], str)):
            raise InvalidAction("请提供 id、revision、action 和 value")
        key = command["id"]
        body = json.dumps(command, sort_keys=True, allow_nan=False)
        with closing(sqlite3.connect(self.path)) as db, db:
            # 在读档前取得写锁，避免两个请求同时按旧余额结算。
            db.execute("BEGIN IMMEDIATE")
            old = db.execute("SELECT command, response FROM receipts WHERE id = ?",
                             (key,)).fetchone()
            if old:
                if body != old[0]:
                    raise Conflict("同一个 id 不能用于不同的行动")
                return json.loads(old[1])

            state = self._read(db)
            if command["revision"] != state["revision"]:
                raise Conflict("存档已变更，请刷新状态")
            result = apply_action(state, command["action"], command["value"])
            state["revision"] += 1
            reply = {"id": key, "revision": state["revision"], "result": result}
            db.execute("UPDATE game SET data = ? WHERE id = 1", (json.dumps(state),))
            db.execute("INSERT INTO receipts VALUES (?, ?, ?)", (key, body, json.dumps(reply)))
            return reply


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        if not self.server.quiet:
            super().log_message(*args)

    def send_json(self, status, data):
        encoded = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def allowed(self):
        port = self.server.server_port
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        if (host not in {f"127.0.0.1:{port}", f"localhost:{port}"}
                or origin not in (None, f"http://{host}")):
            self.send_json(403, {"error": "仅接受本机同源请求"})
            return False
        return True

    def do_GET(self):
        if not self.allowed():
            return
        if self.path != "/state":
            return self.send_json(404, {"error": "请访问 /state"})
        self.send_json(200, self.server.save.read())

    def do_POST(self):
        if not self.allowed():
            return
        if self.path != "/action":
            return self.send_json(404, {"error": "请提交到 /action"})
        if self.headers.get_content_type() != "application/json":
            return self.send_json(415, {"error": "请提交 application/json"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise InvalidAction("请求体长度应在 1 到 4096 字节之间")
            command = json.loads(self.rfile.read(size).decode("utf-8"))
            result = self.server.save.submit(command)
        except Conflict as exc:
            return self.send_json(409, {"error": str(exc)})
        except InvalidAction as exc:
            return self.send_json(400, {"error": str(exc)})
        except (ValueError, RecursionError):
            return self.send_json(400, {"error": "无效的 JSON"})
        self.send_json(200, result)


def make_server(path, port=0, *, quiet=False):
    save = Save(path)
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.save = save
    server.quiet = quiet
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=Path(__file__).with_name("game.sqlite3"))
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with make_server(args.db, args.port) as server:
        print(f"存档位于 {args.db.resolve()}")
        print(f"查看状态 http://127.0.0.1:{server.server_port}/state    Ctrl+C 退出")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
