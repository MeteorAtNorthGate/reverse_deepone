from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import unittest
from uuid import uuid4

from client import act, local_server, request, scratch_save


def command(revision, action, value=None):
    return {"id": uuid4().hex, "revision": revision, "action": action, "value": value}


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.path = self.enterContext(scratch_save())
        self.port = self.enterContext(local_server(self.path))

    def state(self):
        status, state = request(self.port)
        self.assertEqual(status, 200)
        return state

    def race(self, a, b):
        ready = Barrier(2)

        def worker(cmd):
            ready.wait(timeout=5)
            return request(self.port, cmd)

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(worker, [a, b]))

    def test_formation_changes_battle(self):
        loss = act(self.port, "fight", 1)
        self.assertFalse(loss["won"])
        self.assertEqual(loss["turns"][-1]["enemy_hp"], 21)
        self.assertEqual(self.state()["coins"], 0)
        act(self.port, "team", ["oak", "kite"])
        win = act(self.port, "fight", 1)
        self.assertTrue(win["won"])
        self.assertEqual(len(win["turns"]), 4)
        self.assertEqual(self.state()["coins"], 25)
        self.assertTrue(self.state()["stages"][1]["unlocked"])

    def test_invalid_actions_do_not_change_save(self):
        before = self.state()
        for action, value in [("team", ["oak", "oak"]), ("team", ["flint", "oak"]),
                              ("fight", 2), ("fight", True), ("fight", -1),
                              ("train", "kite"), ("recruit", None), ("cheat", 999)]:
            with self.subTest(action=action, value=value):
                self.assertEqual(request(self.port, command(0, action, value))[0], 400)
                self.assertEqual(self.state(), before)

    def test_concurrent_duplicate_battle_pays_once(self):
        act(self.port, "team", ["oak", "kite"])
        fight = command(1, "fight", 1)
        a, b = self.race(fight, fight)
        self.assertEqual(a[0], 200)
        self.assertEqual(a, b)
        self.assertEqual(self.state()["coins"], 25)
        self.assertEqual(self.state()["revision"], 2)
        self.assertEqual(request(self.port, {**fight, "value": 2})[0], 409)

    def test_conflicting_writes_reject_one(self):
        a = command(0, "team", ["oak", "kite"])
        b = command(0, "team", ["reed", "kite"])
        results = self.race(a, b)
        self.assertCountEqual([r[0] for r in results], [200, 409])
        winner = next(body for status, body in results if status == 200)
        self.assertEqual(self.state()["team"], winner["result"]["team"])
        self.assertEqual(self.state()["revision"], 1)

    def test_restart_preserves_save_and_random_result(self):
        with scratch_save() as path:
            with local_server(path) as p:
                act(p, "team", ["oak", "kite"])
                act(p, "fight", 1)
                draw = command(2, "recruit")
                bought = request(p, draw)
                self.assertEqual(bought[0], 200)
                act(p, "train", "kite")
                before = request(p)[1]
            with local_server(path) as p:
                self.assertEqual(request(p, draw), bought)
                self.assertEqual(request(p)[1], before)
                self.assertEqual(before["coins"], 0)
                self.assertEqual(before["levels"]["kite"], 2)
                self.assertIn(bought[1]["result"]["id"], before["levels"])

    def test_can_clear_last_stage_and_replay_first(self):
        act(self.port, "team", ["oak", "kite"])
        for _ in range(4):
            act(self.port, "fight", 1)
        for _ in range(5):
            for key in ["oak", "kite"]:
                act(self.port, "train", key)
        for stage in [2, 3, 1]:
            self.assertTrue(act(self.port, "fight", stage)["won"])
        self.assertEqual(self.state()["cleared"], 3)


if __name__ == "__main__":
    unittest.main()
