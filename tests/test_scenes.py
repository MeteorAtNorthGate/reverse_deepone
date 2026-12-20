from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import threading
import unittest
import zipfile

from assets import Assets, supported
from library import Library, interpret
from media_fixture import A, B, JP, KEY, LOOSE, STILL, STORY, VOICE, pack, populate
from pack_assets import build
from media_health import mp3_length, probe, trim_incomplete_frame
from scenes import SceneLibrary, Visuals
from server import GameServer, byte_range


class ScenesTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.root = self.directory / "download"
        populate(self.root)
        self.archive = pack(self.root, self.directory / "test.zip")

    def test_all_versions_are_independent_and_index_has_no_dialogue(self):
        loose = SceneLibrary(Assets(self.root))
        packed = SceneLibrary(Assets(self.archive))
        self.assertEqual(loose.cards, packed.cards)
        self.assertEqual(len(packed.cards), 15)
        self.assertEqual(packed.listing()["unlinked"], [LOOSE])
        self.assertEqual(packed.stats["media"], 5)
        self.assertEqual(packed.stats["clips"], 2)
        self.assertNotIn("码头", json.dumps(packed.cards, ensure_ascii=False))
        for key, name in ((KEY, "测试员"), (KEY+"_old", "旧版"),
                          (KEY.replace("/zh/", "/ja20251102/"), "記録係")):
            story = packed.read(key)
            self.assertEqual(story, loose.read(key))
            self.assertTrue(story["waiting"])
            f = story["frames"]
            self.assertEqual((f[0]["name"], f[0]["voice"], f[0]["still"]), (name, VOICE, STILL))
            self.assertEqual(f[1]["clips"], [A,B])
            self.assertEqual(f[1]["clips"], f[2]["clips"])
            self.assertEqual(f[3]["clips"], [])
            self.assertIn("航线", packed.read(key,[2])["frames"][-1]["text"])
            self.assertIn("码头", packed.read(key,[1])["frames"][-1]["text"])
        fallback = packed.read("scene/zh/room/adultw/50001")["frames"][0]
        self.assertEqual((fallback["text"], fallback["still"]), ("文字可读", ""))

    def test_transient_still_sprite_and_post_message_voice(self):
        files = {STILL, LOOSE, VOICE}
        script = (f"bg,download/{STILL}\nwait,0.5\nbg,download/{LOOSE}\nclickwait\n"
                  f"sprite,download/{STILL},still,0\nmsg,0,a\nplayvoice,1,download/{VOICE}\n"
                  f"clickwait\nspriteoff,still\nmsg,0,b\nclickwait\nbgoff,0\nmsg,0,c")
        frames = interpret(script, (), files, Visuals(files))["frames"]
        self.assertEqual([f["still"] for f in frames], [STILL,LOOSE,STILL,LOOSE,""])
        self.assertEqual(frames[0]["hold"],500)
        self.assertEqual(frames[2]["voice"],VOICE)

    def test_media_damage_keeps_original_but_prevents_empty_playback(self):
        (self.root / VOICE).write_bytes(b"")
        lib = SceneLibrary(Assets(self.root), health={A:{"size":5120,"issue":"no_frames"}})
        self.assertIn(VOICE,lib.media)
        self.assertEqual(lib.issues[VOICE],"empty")
        self.assertEqual(lib.stats["unplayable"],2)
        scene = lib.read(KEY)
        self.assertEqual(scene["frames"][0]["voice"],"")
        self.assertEqual(scene["frames"][1]["clips"],[B])
        self.assertIn(VOICE,scene["assets"])
        self.assertIn(A,scene["assets"])
        self.assertEqual(probe(BytesIO(),VOICE,0,{}),("empty",None))

    def test_packet_boundaries_and_container_extents(self):
        frame = b"\xff\xfb\x50\xc4"+bytes(17)+b"Info"+bytes.fromhex("000000030000000300000270")+bytes(171)
        self.assertEqual(len(frame),208)
        self.assertEqual(mp3_length(frame),624)
        data = frame+frame[:95]
        self.assertEqual(trim_incomplete_frame(data),frame)
        self.assertEqual(probe(BytesIO(data),VOICE,len(data),{"mp3_with_length":0}),("short",624))
        mp4 = b"\0\0\0\x08ftyp\0\0\0\x08moov\0\0\0\x10mdat"+bytes(8)
        self.assertIsNone(probe(BytesIO(mp4),A,len(mp4),{}))
        self.assertEqual(probe(BytesIO(mp4),A,len(mp4)-1,{}),("boxes",len(mp4)))

    def test_plan_full_lean_and_archive_integrity(self):
        full = self.directory / "full.zip"
        lean = self.directory / "lean.zip"
        report = self.directory / "plan.csv"
        build(self.root, full, "full", report)
        build(self.root, lean, "lean", report)
        self.assertIn(LOOSE, report.read_text("utf-8-sig"))
        source, compact = Assets(full), Assets(lean)
        self.assertEqual(source.sizes.keys()-compact.sizes.keys(), {LOOSE})
        for ref in source.sizes:
            self.assertEqual(source.read(ref), (self.root/ref).read_bytes())
        self.assertEqual(SceneLibrary(source).cards, SceneLibrary(compact).cards)
        self.assertTrue((self.root / LOOSE).is_file())
        with zipfile.ZipFile(full) as z:
            self.assertIsNone(z.testzip())

    def test_untrusted_names_never_exposed(self):
        with zipfile.ZipFile(self.archive, "a") as z:
            for ref in ("../notes.mp3","character/1/adv/image/../../.env",".env","snapshot.json"):
                self.assertFalse(supported(ref))
                z.writestr(ref, "private")
        source = Assets(self.archive)
        self.assertEqual(len(source.skipped), 4)
        self.assertNotIn(".env", source.sizes)
        with self.assertRaises(KeyError):
            source.read("../notes.mp3")
        self.assertEqual(source.text(JP), (self.root/JP).read_text("utf-8"))

    def test_serving_byte_ranges_and_missing_paths(self):
        lib = Library(self.root)
        lib.build_catalog()
        server = GameServer(0, lib, self.directory / "saves", resources=self.archive)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 4)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

        def get(route, method="GET", **headers):
            conn = HTTPConnection("127.0.0.1",server.server_port, timeout=5)
            try:
                conn.request(method,route,headers=headers)
                res = conn.getresponse()
                return res.status, res.headers, res.read()
            finally:
                conn.close()

        self.assertIsNone(server._scenes)
        self.assertEqual(get("/api/game")[0],200)
        self.assertIsNone(server._scenes)
        self.assertEqual(json.loads(get("/api/scenes")[2])["stats"]["count"],15)
        self.assertEqual(json.loads(get("/api/assets")[2])["unlinked"],[LOOSE])
        self.assertIn(KEY,json.loads(get("/api/related?path="+A)[2]))
        self.assertEqual(json.loads(get("/api/related?path="+LOOSE)[2]),[])
        self.assertEqual(get("/api/related?path=../.env")[0],404)
        results=json.loads(get("/api/story?id="+KEY+"&answers=2")[2])
        self.assertIn("航线",results["frames"][-1]["text"])
        expected = (self.root / A).read_bytes()
        path = "/scene-media/" + A
        status, headers, body = get(path, method="HEAD")
        self.assertEqual((status,headers["Content-Type"],int(headers["Content-Length"]),body),
                         (200,"video/mp4",len(expected),b""))
        self.assertEqual(get(path)[2], expected)
        self.assertEqual(get("/play-media/"+A)[2],expected)
        for request, start, end in [("bytes=130-155",130,155), ("bytes=5020-",5020,5119),
                                     ("bytes=-42",5078,5119), ("bytes=5100-6000",5100,5119)]:
            status, headers, body = get(path,Range=request)
            self.assertEqual((status,headers["Content-Range"],body),
                             (206,f"bytes {start}-{end}/5120",expected[start:end+1]))
        self.assertEqual(get("/scene-media/"+VOICE,Range="bytes=-5")[2],expected[-5:])
        for bad in ("bytes=5120-","bytes=4-2","bytes=-0","bytes=3-4,6-7","items=1-"):
            status,headers,_=get(path,Range=bad)
            self.assertEqual((status,headers["Content-Range"]),(416,"bytes */5120"))
        for ref in (STORY, "../.env", "foo.mp4", "%2e%2e/server.py"):
            self.assertEqual(get("/scene-media/"+ref)[0],404)
        self.assertEqual(get(path, Origin="https://example.com")[0],403)
        self.assertEqual(byte_range("bytes=-99", 6), (0,5))
