"""用 python client.py demo 运行临时演示，其他子命令连接本地服务。"""

import argparse
from contextlib import contextmanager
from http.client import HTTPConnection
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Thread
from uuid import uuid4


def request(port, command=None):
    conn = HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        if command is None:
            conn.request("GET", "/state")
        else:
            conn.request("POST", "/action", json.dumps(command), {"Content-Type": "application/json"})
        response = conn.getresponse()
        return response.status, json.loads(response.read())
    finally:
        conn.close()


def act(port, action, value=None):
    _, state = request(port)
    command = {"id": uuid4().hex, "revision": state["revision"], "action": action, "value": value}
    status, data = request(port, command)
    if status != 200:
        raise ValueError(data["error"])
    return data["result"]


def show(port):
    _, state = request(port)
    print(f"存档版本 {state['revision']}    金币 {state['coins']}    已过关 {state['cleared']}")
    for member in state["roster"]:
        key = member["id"]
        position = (["前排", "后排"][state["team"].index(key)]
                    if key in state["team"] else "候补")
        print(f"  {position}  {key:6} {member['name']}  等级 {member['level']}  "
              f"生命 {member['hp']:2}  攻击 {member['attack']:2}")
    for stage in state["stages"]:
        print(f"  {stage['id']}  {stage['name']}  "
              f"生命 {stage['hp']:3}  攻击 {stage['attack']:2}  "
              f"{'可挑战' if stage['unlocked'] else '未解锁'}")


@contextmanager
def scratch_save():
    with NamedTemporaryFile(dir=Path(__file__).parent, suffix=".sqlite3", delete=False) as file:
        path = Path(file.name)
    try:
        yield path
    finally:
        path.unlink(missing_ok=True)


@contextmanager
def local_server(path):
    from server import make_server
    with make_server(path, quiet=True) as server:
        thread = Thread(target=server.serve_forever, args=(0.05,))
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join()


def report_battle(front, result):
    turns = result["turns"]
    if result["won"]:
        print(f"{front}在前，第 {len(turns)} 回合获胜，获得 {result['reward']} 金币。")
    else:
        print(f"{front}在前，挑战失败。敌人剩余生命 {turns[-1]['enemy_hp']}。")


def demo():
    with scratch_save() as path:
        with local_server(path) as port:
            show(port)
            report_battle("纸鸢", act(port, "fight", 1))
            act(port, "team", ["oak", "kite"])
            report_battle("老橡", act(port, "fight", 1))
            trained = act(port, "train", "kite")
            recruited = act(port, "recruit")
            print(f"纸鸢升至 {trained['level']} 级，招募了{recruited['name']}。")
            before = request(port)
        with local_server(path) as port:
            if request(port) != before:
                raise RuntimeError("读档结果有差异")
            print("服务重启，读档一致。")
            show(port)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    actions = parser.add_subparsers(dest="action", required=True)
    for name in ("demo", "show", "recruit"):
        actions.add_parser(name)
    actions.add_parser("team").add_argument("value", nargs=2, metavar="UNIT")
    actions.add_parser("train").add_argument("value", metavar="UNIT")
    actions.add_parser("fight").add_argument("value", type=int, metavar="STAGE")
    args = parser.parse_args()
    try:
        if args.action == "demo":
            demo()
        elif args.action == "show":
            show(args.port)
        else:
            result = act(args.port, args.action, getattr(args, "value", None))
            print(json.dumps(result, ensure_ascii=False, indent=2))
    except ConnectionRefusedError:
        parser.exit(1, "无法连接本机服务，请先启动 server.py 并确认端口。\n")
    except ValueError as exc:
        parser.exit(1, f"{exc}\n")
