"""Quest reactions remain optional, speaker-specific and branch-stable."""
import hashlib
import json
from pathlib import Path
import unittest

from quest_voice import NAMES, apply_reactions, select_reactions

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / "build/stories.zip"
BANK = ROOT / "web/reactions/index.json"


class QuestVoiceTests(unittest.TestCase):
    def test_combat_calls_take_priority_over_hesitation(self):
        gasp = {"name":"赤井亞紗花","focus":"100103","cast":["100103"],
                "expressions":["anger"],"text":"「唔……！」"}
        self.assertEqual(list(select_reactions("q",[gasp])), [(0, "1001", "strain")])
        gasp["expressions"] = ["surprise"]
        self.assertEqual(list(select_reactions("q",[gasp])), [(0, "1001", "startle")])
        call = {"name":"赤井亞紗花","text":"「別來妨礙我！」"}
        self.assertEqual(list(select_reactions("q",[gasp,call])), [(1, "1001", "move")])

    def test_cues_skip_narrators_unknown_speakers_and_supplied_voices(self):
        rows = [
            {"text":"「谢谢！」", "name":"旁白"},
            {"text":"「谢谢！」", "name":"诺恩", "voice":"existing.mp3"},
            {"text":"「谢谢！」", "name":"诺恩"},
            {"text":"「謝謝！」", "name":"諾恩・納爾維諾特"},
            {"text":"「对不起！」", "name":"赤井亚纱花"},
            {"text":"「謝謝！」", "name":"諾恩"},
            {"text":"「对不起！」", "name":"赤井亚纱花"},
            {"text":"「……」", "name":"诺恩"},
            {"text":"「行こう！」", "name":"アサカ"},
        ]
        expected = [(3, "1014", "thanks"), (6, "1001", "sorry"), (8, "1001", "go")]
        for end in range(1, len(rows)+1):
            self.assertEqual(list(select_reactions("q", rows[:end])), [r for r in expected if r[0]<end])
        apply_reactions("q", rows, {})
        self.assertFalse(any("reaction" in f for f in rows))
        apply_reactions("q", rows, {"1014":{"thanks":{"clip":"a.mp3"}}})
        self.assertEqual([r["reaction"]["clip"] for r in rows if "reaction" in r], ["a.mp3"])
        self.assertEqual(rows[1]["voice"], "existing.mp3")

    @unittest.skipUnless(BUNDLE.is_file() and BANK.is_file(), "local main story and reaction pack required")
    def test_every_reachable_path_matches_the_exported_clips(self):
        from audit import routes
        from library import Library

        library = Library.packed(BUNDLE)
        self.addCleanup(library.root.root.close)
        bank = json.loads(BANK.read_bytes())
        found = set()
        paths = cues = episodes = 0
        for chapter in library.chapters.values():
            for key in chapter:
                episodes += 1
                start = cues
                for _, frames in routes(library.scripts[key].read(), library.media):
                    paths += 1
                    apply_reactions(key, frames, bank)
                    last, recent = -100, {}
                    for i, speaker, cue in select_reactions(key, frames):
                        row = frames[i]
                        self.assertFalse(row.get("voice"))
                        self.assertEqual(NAMES[row["name"]], speaker)
                        self.assertEqual(row["reaction"], bank[speaker][cue])
                        self.assertGreaterEqual(i-last, 2)
                        self.assertGreaterEqual(i-recent.get(cue, -100), 6)
                        last, recent[cue] = i, i
                        found.add((speaker, cue))
                        cues += 1
                self.assertGreater(cues, start, key)
        self.assertEqual((episodes, paths, cues, len(found), len(bank)), (170, 219, 4033, 340, 33))
        self.assertEqual(found, {(s, c) for s in bank for c in bank[s]})
        for speaker, cue in found:
            meta = bank[speaker][cue]
            path = BANK.parent / f"R{speaker}-{cue}.mp3"
            digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
            self.assertEqual(meta["clip"], f"{path.name}?v={digest}")
            self.assertEqual(meta["unit"], speaker)
            self.assertTrue(250 <= meta["ms"] <= 2200)
            self.assertTrue(meta["ja"] and meta["zh"])
