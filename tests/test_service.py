from http.client import HTTPConnection
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest

from library import Library, interpret, plain, ROOM, art_path, expression
from build import pack_resources
from server import GameServer, ASSETS
from audit import routes


class ParserTests(unittest.TestCase):
    def test_expression_tags_and_slot_order(self):
        self.assertEqual(expression("body:anger:weapon_white"),"anger")
        self.assertEqual(expression("weapon:body:sad"),"sad")
        self.assertEqual(expression("normal:smile2"),"smile")
        self.assertEqual(expression("surprise"),"surprise")
        for spec in ("body:normal","body:unique5","body:006","unknown","body:../smile"):
            self.assertEqual(expression(spec),"normal")
        script = """spriteatlas,download/character/100101/adv/atlas/stand_a,body:smile,a,240
spriteatlas,download/character/100102/adv/atlas/stand_a,body:shy,b,-120
msg,1,A
select,X,Y
if,select_===_1
spriteatlas,download/character/100101/adv/atlas/stand_a,body:sad,a,-260
elseif,select_===_2
spriteatlas,download/character/100101/adv/atlas/stand_a,body:anger,a,100
endif
msg,1,B
spriteoff,b
msg,1,C
spriteatlas,download/character/100101/adv/atlas/stand_a,body:unique,a,240
msg,1,D
spriteoff,all
msg,1,E"""
        for answer, order in [(1,["sad","shy"]),(2,["shy","anger"])]:
            frames=interpret(script,[answer],{art_path("100103")})["frames"]
            self.assertEqual(frames[0]["cast"],["100103","100103"])
            self.assertEqual(frames[0]["expressions"],["shy","smile"])
            self.assertEqual(frames[2]["expressions"],order)
            self.assertEqual(frames[3]["expressions"],["sad" if answer==1 else "anger"])
            self.assertNotIn("expressions",frames[4])
            self.assertNotIn("expressions",frames[5])

    def test_markup_and_choices(self):
        self.assertEqual(plain(r"<size=20><ruby>字|じ</ruby>，&amp;\n尾</size>"),"字，&\n尾")
        script = "name,<b>名</b>,,\nmsg,1,one,two,,\nselect,选项1　甲,選項2　乙\n" \
                 "if,select_===_1\nmsg,0,A\nelseif,select_===_2\nmsg,0,B\nendif\nendif\nmsg,1,C"
        r = interpret(script)
        self.assertEqual(r["frames"][0]["text"], "one,two")
        self.assertEqual(r["frames"][1]["options"],["甲","乙"])
        self.assertTrue(r["waiting"])
        self.assertTrue(interpret(script, [3])["waiting"])
        outcomes = [tuple(f["text"] for f in frames if "text" in f) for _,frames in routes(script,{})]
        self.assertEqual(outcomes,[("one,two","A","C"),("one,two","B","C")])

    def test_actors_voice_and_missing_files(self):
        ref = "adv/voice/character/1001/a_001.mp3"
        script = ("bg,download/"+ROOM+"\nspriteatlas,download/character/100101/adv/atlas,body:x,asaka,-10\n"
                  "msg,1,hi\nplayvoice,1,/download/"+ref+"\nclickwait\nspriteoff,all,0\nmsg,1,there")
        frames = interpret(script, [], {ref,ROOM,art_path("100103")})["frames"]
        self.assertEqual(frames[0]["cast"],["100103"])
        self.assertEqual(frames[0]["voice"],ref)
        self.assertEqual(frames[0]["bg"],"room")
        self.assertEqual(frames[1]["cast"],[])
        self.assertFalse(interpret(script)["frames"][0]["voice"])

    def test_index_excludes_unlisted_folders_and_roundtrips(self):
        with TemporaryDirectory() as t:
            root = Path(t)
            for name in ("quest/10001/100101001.txt","quest/10001/100110001.txt",
                         "event/20041/1012812_CN.txt","character/1001/adultr/100100.txt",
                         "character/1001/extra/bad.txt","room/adultr/123.txt"):
                p = root / "adv/text" / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text("msg,0,文", "utf-8")
            lib = Library(root)
            self.assertEqual(len(lib.scripts),3)
            self.assertEqual(len(lib.chapters["10001"]),1)
            pack_resources(lib, root/"data.zip")
            packed = Library.packed(root/"data.zip")
            self.assertEqual(packed.cards,lib.cards)
            self.assertEqual(packed.scripts["event/20041/1012812_CN"].read(),"msg,0,文")
            packed.root.root.close()


class ServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        p = Path(cls.temp.name)/"adv/text/quest/10001/100101001.txt"
        p.parent.mkdir(parents=True)
        p.write_text("msg,0,Hello\n","utf8")
        lib = Library(Path(cls.temp.name))
        lib.build_catalog()
        cls.server = GameServer(0,lib,Path(cls.temp.name)/"saves")
        cls.thread = threading.Thread(target=cls.server.serve_forever,daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(5)
        cls.temp.cleanup()

    def request(self,path,body=None,headers=None):
        conn = HTTPConnection("127.0.0.1",self.server.server_port,timeout=5)
        try:
            conn.request("GET" if body is None else "POST",path,body,headers or {})
            res = conn.getresponse()
            return res.status,res.read()
        finally:
            conn.close()

    def test_static_and_story_allowlist(self):
        for route in ["/","/app.mjs","/home-voice.mjs","/api/catalog","/api/story?id=quest/10001/100101001"]:
            self.assertEqual(self.request(route)[0],200)
        for route in ["/.env","/.git/config","/../.env","/server.py","/api/story?id=../.env","/media/test"]:
            self.assertEqual(self.request(route)[0],404)
        self.assertEqual(self.request("/api/game",headers={"Host":"elsewhere"})[0],403)
        self.assertEqual(self.request("/api/game",headers={"Origin":"https://example.com"})[0],403)

    def test_home_voice_pack_is_optional_and_private_files_stay_outside_web(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            folder = root / "voices"
            folder.mkdir()
            index = folder / "index.json"
            for data, expected in [(None,{}), (b'incomplete',{}),
                                   (b'{"home":{},"birthday":{}}', {"home":{}, "birthday":{}})]:
                if data:
                    index.write_bytes(data)
                with GameServer(0, self.server.library, root / "save", web=root) as server:
                    self.assertEqual(server.voices, expected)
                    self.assertNotIn("/voices/index.json", server.files)
        for route in ("/voices/index.json","/voices/home-ja.jsonl","/voices/../.env"):
            self.assertEqual(self.request(route)[0],404)

    def test_save_conflict_and_previous_snapshot(self):
        h = {"X-Game":"reverie"}
        a = json.dumps({"revision":0,"state":{"version":1,"name":"A"}})
        b = json.dumps({"revision":1,"state":{"version":1,"name":"B"}})
        self.assertEqual(self.request("/api/save",a)[0],403)
        self.assertEqual(self.request("/api/save",b"[]",h)[0],400)
        self.assertEqual(self.request("/api/save",a,h)[0],200)
        self.assertEqual(self.request("/api/save",a,h)[0],409)
        self.assertEqual(self.request("/api/save",b,h)[0],200)
        self.assertEqual(json.loads(self.request("/api/game")[1])["state"]["name"],"B")
        backup=self.server.saves.directory/"previous.json"
        self.assertEqual(json.loads(backup.read_bytes())["state"]["name"],"A")


@unittest.skipUnless((ASSETS/"adv/text/quest").is_dir(),"external pack not installed")
class PackTests(unittest.TestCase):
    def test_actual_routes(self):
        lib = Library(ASSETS)
        self.assertEqual(len(lib.scripts),6008)
        self.assertEqual([len(c) for c in lib.chapters.values()],[10]*17)
        for key,number in (("quest/10001/100101001",2),("event/20170/1037104",6),
                           ("event/20207/1044702",2)):
            endings = list(routes(lib.scripts[key].read(),lib.media))
            self.assertEqual(len(endings),number)
            for _,frames in endings:
                self.assertTrue(any("text" in f for f in frames))


if __name__ == "__main__":
    unittest.main()
