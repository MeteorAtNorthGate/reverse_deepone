"""Validate a running portable release. No writes, login, screenshots or dialogue dumps."""
import argparse
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
import json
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


def check(port, path):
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
    p.add_argument("--routes",action="store_true",help="verify all base stories against the expression pack")
    p.add_argument("--archive",type=Path,default=ROOT/"release"/PACKNAME)
    args=p.parse_args()
    if not (args.port or args.headers or args.routes):
        p.error("Select --port, --headers or --routes")
    if args.port:
        check(args.port,args.archive)
    if args.headers:
        inspect_formats(args.archive)
    if args.routes:
        inspect_routes(args.archive)
