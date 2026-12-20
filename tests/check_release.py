"""Validate a running portable release. No writes, login, screenshots or dialogue dumps."""
import argparse
import hashlib
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
import json
import re
import sys
from urllib.parse import urlencode
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from assets import Assets, PACKNAME
from expressions import MEMBER, Expressions
from library import ART, MOODS, Library, art_path
from media_health import scan


def inspect_formats(path):
    counts,issues = scan(Assets(path))
    expected = json.loads((ROOT/"inventory/media-health.json").read_bytes())["issues"]
    print("Media headers:",counts,"known incomplete files:",len(issues),flush=True)
    assert issues == expected, "Media integrity has changed"


def inspect_routes(path):
    """Exhaust the base reader's options and match visible actor slots to finished strips."""
    from audit import routes

    library = Library.packed(ROOT/"build/stories.zip")
    faces = Expressions.for_game(library.media,path)
    pairs = set()
    count = changed = total = holds = 0
    try:
        assert set(faces.index) == ART, "Missing expression strips"
        for key, entry in library.scripts.items():
            for answers, frames in routes(entry.read(), library.media):
                count += 1
                for frame in frames:
                    total += "text" in frame
                    changed += "expressions" in frame
                    holds += len(frame.get("before",[]))
                    for moment in (*frame.get("before",[]),frame):
                        if "expressions" not in moment:
                            continue
                        assert len(moment["cast"]) == len(moment["expressions"]), (key,answers)
                        assert any(m != "normal" for m in moment["expressions"])
                        for art, mood in zip(moment["cast"], moment["expressions"]):
                            if mood != "normal":
                                assert mood in faces.index[art][3], (key,answers,art,mood)
                                pairs.add((art,mood))
        print(f"{len(library.scripts):,} episodes, {count:,} paths, {changed:,}/{total:,} "
              f"dialogue frames with expressions, {holds:,} timed shots, {len(pairs)} distinct visible pairs. "
              "Repeat visits on different paths counted separately.",flush=True)
    finally:
        faces.close()
        library.root.root.close()


def check(port, path, require_voices=False, require_campaign=False):
    def request(route, status=200, method="GET", **headers):
        connection = HTTPConnection("127.0.0.1", port, timeout=90)
        try:
            connection.request(method, route, headers=headers)
            r = connection.getresponse()
            assert r.status == status, (route, r.status)
            return r.headers, r.read()
        finally:
            connection.close()

    def get(route):
        return json.loads(request(route)[1])

    source = Assets(path)
    game = get("/api/game")
    if require_campaign:
        web = ROOT / "web"
        assert game["backdrops"] == [f"{i:02}" for i in range(1,18)]
        assert set(game["score"]) == {"tender", "aquarium", "wood", "voyage", "will",
                                      "clear", "overlap", "duel", "release", "fracture"}
        assert game["voices"]["pitch"] == 1.5
        for script in ("campaign.css", "campaign.mjs", "campaign-panels.mjs", "encounter.mjs"):
            assert request("/"+script)[1] == (web/script).read_bytes()
        unique = set()
        for name in game["backdrops"]:
            ref = "chapters/"+name+".png"
            headers, body = request("/"+ref)
            assert headers["Content-Type"] == "image/png" and body.startswith(b"\x89PNG")
            assert body == (web/ref).read_bytes()
            unique.add(hashlib.sha256(body).digest())
        assert len(unique) == 17
        for name in game["score"]:
            ref = "score/"+name+".mp3"
            headers, body = request("/"+ref)
            assert headers["Content-Type"] == "audio/mpeg" and len(body) > 18000
            assert body == (web/ref).read_bytes()
            assert request("/"+ref,206,Range="bytes=-32")[1] == body[-32:]
            assert request("/"+ref,206,Range="bytes=8192-8223")[1] == body[8192:8224]
        bank = json.loads((web/"reactions/index.json").read_bytes())
        assert len(bank) == 33 and sum(map(len,bank.values())) == 340
        for unit, cues in bank.items():
            for cue, row in cues.items():
                clip = row["clip"]
                assert re.fullmatch(r"R\d{4}-[a-z]+\.mp3\?v=[a-f0-9]{12}",clip)
                headers, body = request("/reactions/"+clip)
                assert headers["Content-Type"] == "audio/mpeg" and len(body) > 2000
                assert body == (web / "reactions" / f"R{unit}-{cue}.mp3").read_bytes()
                assert hashlib.sha256(body).hexdigest()[:12] == clip.split("=")[1]
        opening = get("/api/story?id=quest/10001/100101001")["frames"]
        assert opening[0]["reaction"] == bank["1014"]["hey"]
        event = get("/api/story?id=event/20198/1042404")["frames"]
        assert not any("reaction" in row for row in event)
        for ref in ("/reactions/index.json", "/score/index.json", "/chapters/00.png"):
            request(ref,404)
        print("Verified 17 chapter paintings, 9 music tracks, glass and 340 short clips for 33 speakers.",flush=True)
    if require_voices:
        assert game.get("voices") == json.loads((ROOT / "web/voices/index.json").read_bytes())
        voices = game["voices"]
        assert len(voices["home"]) == 31 and len(voices["birthday"]) == 12
        queues = list(voices["home"].values())
        assert sum(map(len, queues)) == 288
        assert sum(len(group) == 2 for queue in queues for group in queue) == 3
        turns = [turn for queue in queues for group in queue for turn in group]
        turns.extend(voices["birthday"].values())
        assert len(turns) == len({row["id"] for row in turns}) == 303
        size = 0
        for row in turns:
            clip = row["clip"]
            assert re.fullmatch(r"(?:C\d{3}-[123][ab]?|B\d{4})\.mp3\?v=[a-f0-9]{12}", clip)
            assert row["id"] == clip.split(".")[0] and row["zh"] and row["ja"]
            headers, body = request("/voices/" + clip)
            assert headers["Content-Type"] == "audio/mpeg" and len(body) > 3000
            assert hashlib.sha256(body).hexdigest()[:12] == clip.split("=")[1]
            assert body == (ROOT / "web/voices" / (row["id"] + ".mp3")).read_bytes()
            size += len(body)
        for ref in ("index.json", "home-ja.jsonl", "model.safetensors", "B0000.mp3"):
            request("/voices/" + ref,404)
        print(f"Verified 303 home clips including 12 birthday greetings ({size:,} bytes).",flush=True)
    if source.has_expressions:
        assert request("/expressions.mjs")[1]
        with zipfile.ZipFile(path) as outer:
            data = outer.read(MEMBER)
        faces = Expressions({art_path(art) for art in ART}, BytesIO(data), strict=True)
        try:
            assert game["expressions"] == faces.index and set(faces.index) == ART
            for art, (x, y, side, moods, route) in faces.index.items():
                assert side == 128 and tuple(moods) == MOODS
                assert route == f"/faces/{art}-{faces.pack.getinfo(art+'.png').CRC:08x}.png"
                headers, body = request(route)
                assert headers["Content-Type"] == "image/png"
                assert "max-age=" in headers["Cache-Control"]
                assert body == faces.pack.read(art+".png")
        finally:
            faces.close()
        for invalid in ("/faces/100103.png", "/faces/index.json", "/faces/runner.key",
                        "/scene-media/"+MEMBER, "/media/"+MEMBER):
            request(invalid,404)
        for branch, expected in ((1,["surprise","smile"]), (2,["sad","normal"])):
            frames = get("/api/story?id=quest/10001/100101001&answers="+str(branch))["frames"]
            assert frames[2]["expressions"] == ["normal","smile"]
            assert frames[8]["expressions"] == expected
        shots=get("/api/story?id=event/20198/1042404")["frames"][0]["before"]
        assert shots[1]["expressions"]==["normal","shy","normal","shy"]
        print(f"Verified {len(ART)} face strips, {len(ART)*len(MOODS)} expressions and both opening choices.",flush=True)
    else:
        assert not game.get("expressions"), "The game must work with older companion packs"
    assert game["manifest"]["count"] == len(get("/api/catalog")) == 6008
    assert len(game["manifest"]["chapters"]) == 17
    for ref in ("/","/extras.css","/extras.mjs","/player.mjs","/app.mjs"):
        assert request(ref)[1]
    result = get("/api/scenes")
    stats, cards = result["stats"], result["cards"]
    print("Portable catalog:",stats,flush=True)
    assert stats["source"] == "pack" and stats["count"] == len(cards) == 4344
    assert len({c["id"] for c in cards}) == len(cards)
    assert sum(bool(e["clips"]) for e in cards if e["lang"]=="zh") == 312
    entries = get("/api/assets")
    media = {k:v for k,v in source.sizes.items() if k.endswith((".jpg",".png",".mp3",".mp4"))}
    assert dict(entries["files"]) == media
    assert stats["media"] == len(media)
    assert len(entries["unlinked"]) == len(media)-94860
    assert stats["damaged"] == len(entries["issues"]) == 23
    assert stats["unplayable"] == 6 and stats["empty"] == 4
    assert len(entries["recovered"]) == stats["recovered"] == 17
    with zipfile.ZipFile(ROOT/"inventory/recovered.zip") as repaired:
        for ref in entries["recovered"]:
            assert request("/play-media/"+ref)[1] == repaired.read(ref)
            assert request("/scene-media/"+ref)[1] == source.read(ref)
            assert request("/play-media/"+ref,206,Range="bytes=-32")[1] == repaired.read(ref)[-32:]
    print("All 17 recovered streams and original files verified.",flush=True)
    selected = {}
    for c in cards:
        selected.setdefault((c["lang"], c["category"], c["kind"], c["number"].endswith("_old")),c["id"])
    selected[()] = "scene/zh/character/1001/adultr/10010705"
    for key in selected.values():
        response = get("/api/story?"+urlencode({"id":key}))
        assert response["frames"], key
        assert set(response["assets"]) <= media.keys()
        if key==selected[()]:
            assert len({clip for f in response["frames"] for clip in f["clips"]}) == 5
    print("Script variants:",len(selected),flush=True)
    largest = max(media, key=media.get)
    samples = {largest, *entries["unlinked"][:1]}
    for ext in (".mp3",".mp4",".png",".jpg"):
        paths = [ref for ref in media if ref.endswith(ext)]
        samples.update((paths[0], paths[len(paths)//2], paths[-1]))
    for ref in samples:
        url = "/scene-media/"+ref
        length = media[ref]
        h, body = request(url,method="HEAD")
        assert int(h["Content-Length"])==length and h["Accept-Ranges"]=="bytes" and not body
        for start in (0, length//2, length-32):
            with source.open(ref,start) as f:
                expected = f.read(32)
            h, body = request(url,206,Range=f"bytes={start}-{start+31}")
            assert h["Content-Range"] == f"bytes {start}-{start+31}/{length}" and body==expected
    with zipfile.ZipFile(path) as z:
        expected = z.read(largest)
        assert request("/scene-media/"+largest)[1] == expected
    print(f"Byte ranges verified for {len(samples)} files. Largest full response: {len(expected):,} bytes.",flush=True)
    for route in ("/.env","/scene-media/../.env","/api/story?id=scene/../../server.py"):
        request(route,404)
    request("/scene-media/"+largest,416,Range="bytes=999999999-")
    print("Release checks passed.",flush=True)


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port",type=int)
    p.add_argument("--headers",action="store_true")
    p.add_argument("--voices",action="store_true",help="compare the current home voice pack with all hosted MP3s")
    p.add_argument("--campaign",action="store_true",help="verify chapter backgrounds, score and quest reactions")
    p.add_argument("--routes",action="store_true",help="verify all base stories against the expression pack")
    p.add_argument("--archive",type=Path,default=ROOT/"release"/PACKNAME)
    args=p.parse_args()
    if not (args.port or args.headers or args.routes):
        p.error("Select --port, --headers or --routes")
    if (args.voices or args.campaign) and not args.port:
        p.error("--voices and --campaign require a running release and --port")
    if args.port:
        check(args.port,args.archive,args.voices,args.campaign)
    if args.headers:
        inspect_formats(args.archive)
    if args.routes:
        inspect_routes(args.archive)
