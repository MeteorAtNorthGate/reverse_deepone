"""Tests for immutable expression packs and untrusted input at the ZIP boundary."""
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile
import zlib

from assets import Assets
from expressions import Expressions, MEMBER, include_expressions
from library import art_path,Library,interpret


def blank_png(w,h):
    def block(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
    header=struct.pack(">IIBBBBB",w,h,8,6,0,0,0)
    return b"\x89PNG\r\n\x1a\n"+block(b"IHDR",header)+block(b"IDAT",zlib.compress(bytes((4*w+1)*h)))+block(b"IEND",b"")


class FacePacks(unittest.TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder=Path(temp.name)
        self.path=self.folder/"expressions.zip"
        self.media={art_path("100103")}
        self.picture=blank_png(64,32)

    def make(self,spec,extra=False):
        with ZipFile(self.path,"w") as z:
            z.writestr("index.json",json.dumps({"version":1,"strips":{"100103":spec}}))
            z.writestr("100103.png",self.picture)
            if extra:
                z.writestr("drafts/before.png",self.picture)

    def test_untrusted_extra_files_and_invalid_geometry(self):
        for row in ([900,1100,128,["smile","sad"]],[20,20,16,["smile","sad","shy"]],
                    [5,5,16,["smile","smile"]],[5,5,16,["smile","../bad"]]):
            self.make(row)
            with self.assertRaises(ValueError):
                Expressions(self.media,self.path,strict=True)
        self.make([5,5,16,["smile","sad"]],True)
        with self.assertRaises(ValueError):
            Expressions(self.media,self.path,strict=True)
        pack=Expressions(self.media,self.path)
        try:
            self.assertEqual(list(pack.index),["100103"])
            self.assertEqual(len(pack.files),1)
        finally:
            pack.close()

    def test_overlay_is_in_companion_pack_only(self):
        self.make([580,490,16,["smile","sad"]])
        game=self.folder/"Reverie.assets.zip"
        with ZipFile(game,"w") as z:
            z.writestr(art_path("100103"),self.picture)
        self.assertFalse(Expressions.for_game(self.media,game).index)
        with ZipFile(game,"a") as z:
            include_expressions(z,self.path)
        assets=Assets(game)
        self.assertTrue(assets.has_expressions)
        self.assertEqual(set(assets.sizes),self.media)
        self.assertFalse(assets.skipped)
        pack=Expressions.for_game(self.media,game)
        try:
            x,y,side,moods,url=pack.index["100103"]
            self.assertEqual([x,y,side,moods],[580,490,16,["smile","sad"]])
            self.assertRegex(url,r"^/faces/100103-[0-9a-f]{8}\.png$")
            self.assertEqual(pack.files[url].read_bytes(),self.picture)
        finally:
            pack.close()
        with ZipFile(game,"w") as z:
            z.writestr(MEMBER,b"not a zip file")
        with self.assertLogs(level="WARNING"):
            self.assertFalse(Expressions.for_game(self.media,game).index)

    def test_opening_routes(self):
        path=Path(__file__).resolve().parents[1]/"build/stories.zip"
        if not path.is_file():
            self.skipTest("No local scripts")
        lib=Library.packed(path)
        self.addCleanup(lib.root.root.close)
        text=lib.scripts["quest/10001/100101001"].read()
        first,second=[interpret(text,[answer],lib.media)["frames"] for answer in (1,2)]
        self.assertEqual(first[2]["expressions"],["normal","smile"])
        self.assertNotIn("expressions",first[4])
        self.assertEqual(first[5]["expressions"],["surprise","normal"])
        self.assertEqual(first[8]["expressions"],["surprise","smile"])
        self.assertEqual(second[8]["expressions"],["sad","normal"])
        montage=interpret(lib.scripts["event/20198/1042404"].read(),[],lib.media)["frames"]
        self.assertEqual(len(montage),45)
        shots=montage[0]["before"]
        self.assertEqual([s["hold"] for s in shots],[1000]*3)
        self.assertEqual([len(s["cast"]) for s in shots],[4,4,3])
        self.assertEqual(shots[1]["cast"][1],"104604")
        self.assertEqual(shots[1]["expressions"],["normal","shy","normal","shy"])

    def test_timed_poses_keep_dialogue_indices_and_dont_repeat_visible_lines(self):
        pose="spriteatlas,download/character/100103/adv/atlas/stand_a,body:smile,A,0"
        clear="wait,0.5\nendwait\nspriteoff,all,0"
        script=f"{pose}\n{clear}\nmsg,0,First\n{pose}\nwait,0.5\nmsg,0,Second\n{clear}\nmsg,0,Third"
        frames=interpret(script,media=self.media)["frames"]
        self.assertEqual([f["text"] for f in frames],["First","Second","Third"])
        self.assertEqual(frames[0]["before"][0]["hold"],500)
        self.assertEqual(frames[0]["before"][0]["expressions"],["smile"])
        self.assertNotIn("before",frames[1])
        self.assertNotIn("before",frames[2])
        self.assertFalse(frames[2]["cast"])
        self.assertNotIn("before",interpret(script)["frames"][0])
