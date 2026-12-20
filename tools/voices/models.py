"""Fetch only the Japanese inference weights, tokenizer and voice styles."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import sys
import tarfile
import time
from urllib.request import Request, urlopen

LAB = Path(__file__).resolve().parents[3] / "voice-lab"
MODELS = LAB / "models"
SOURCES = {
    "ku-nlp/deberta-v2-large-japanese-char-wwm": (
        "547b0e8b044fba3f9b84d0ab9f990440bd130c8b",
        ["config.json", "vocab.txt", "tokenizer_config.json", "special_tokens_map.json", "model.safetensors"],
    ),
    "litagin/style_bert_vits2_jvnv": (
        "205830ca1d49e666ddfbf2a755f0108e9cade4dd",
        ["jvnv-F1-jp/jvnv-F1-jp_e160_s14000.safetensors", "jvnv-F2-jp/jvnv-F2_e166_s20000.safetensors"]
        + [f"jvnv-F{n}-jp/{name}" for n in (1, 2) for name in ("config.json", "style_vectors.npy")],
    ),
    "zgock/style-bert-vits2-zonoko-cc0": (
        "42ffa68c2ba50978ad105ad7fb823cc5fe2dc06f",
        ["zonoko/config.json", "zonoko/style_vectors.npy", "zonoko/zonoko_e100_s4300.safetensors"],
    ),
}


def segment(url, path, start, end, size):
    pos = start + (path.stat().st_size if path.exists() else 0)
    if pos > end:
        raise ValueError(f"Unexpected partial size for {path.name}")
    failures = 0
    while pos < end:
        limit = min(end, pos + 12 * 1024**2)
        try:
            headers = {"Range": f"bytes={pos}-{limit-1}"} if pos or limit != size else {}
            with urlopen(Request(url, headers=headers), timeout=30) as r:
                if headers and r.headers.get("Content-Range") != f"bytes {pos}-{limit-1}/{size}":
                    raise ValueError(f"Unexpected range for {path.name}")
                with path.open("ab") as f:
                    while pos < limit:
                        chunk = r.read(min(limit - pos, 256 * 1024))
                        if not chunk:
                            raise OSError("Partial read")
                        f.write(chunk)
                        pos += len(chunk)
                failures = 0
        except OSError as exc:
            print(path.name, pos, exc, flush=True)
            failures += 1
            if failures == 10:
                raise
            time.sleep(1 + failures)


def dictionary():
    path = MODELS / "dic.tar.gz"
    path.parent.mkdir(exist_ok=True, parents=True)
    url = "https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz"
    segment(url, path, 0, 23646843, 23646843)
    if hashlib.sha256(path.read_bytes()).hexdigest() != "fe6ba0e43542cef98339abdffd903e062008ea170b04e7e2a35da805902f382a":
        raise ValueError("Open JTalk dictionary verification failed")
    with tarfile.open(path) as bundle:
        bundle.extractall(path=MODELS, filter="data")


def download(job):
    repo, revision, item = job
    name = item["rfilename"]
    target = MODELS / repo / name
    target.parent.mkdir(parents=True, exist_ok=True)
    size = item["size"]

    def verified(path):
        if not path.is_file() or path.stat().st_size != size:
            return False
        with path.open("rb") as fp:
            if "lfs" in item:
                return hashlib.file_digest(fp, "sha256").hexdigest() == item["lfs"]["sha256"]
            raw = f"blob {size}\0".encode() + fp.read()
            return hashlib.sha1(raw).hexdigest() == item["blobId"]

    if verified(target):
        return
    tmp = target.with_suffix(target.suffix + ".part")
    url = f"https://huggingface.co/{repo}/resolve/{revision}/{name}"
    # Keep partial downloads for the next run. Verify the merged file against the pinned revision.
    start = tmp.stat().st_size if tmp.exists() else 0
    if size < 16 * 1024**2:
        segment(url, tmp, 0, size, size)
    elif start < size:
        count = 4 if size > 500_000_000 else 2
        step = (size - start + count - 1) // count
        parts = []
        with concurrent.futures.ThreadPoolExecutor(count) as pool:
            for pos in range(start, size, step):
                path = tmp.with_suffix(f".{pos}.chunk")
                parts.append((path, pool.submit(segment, url, path, pos, min(size, pos+step), size)))
            for path, task in parts:
                task.result()
        with tmp.open("ab") as f:
            for path, _ in parts:
                with path.open("rb") as part:
                    while chunk := part.read(1024 * 1024):
                        f.write(chunk)
                path.unlink()
    if not verified(tmp):
        raise ValueError(f"Verification failed for {name}")
    tmp.replace(target)
    print("Verified", name, size, flush=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        SOURCES = {"Systran/faster-whisper-small": (
            "536b0662742c02347bc0e980a01041f333bce120",
            ["config.json", "tokenizer.json", "vocabulary.txt", "model.bin"],
        )}
    else:
        dictionary()
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        pending = []
        for repo, (revision, files) in SOURCES.items():
            with urlopen(f"https://huggingface.co/api/models/{repo}/revision/{revision}?blobs=true", timeout=45) as r:
                info = json.load(r)
            if info["sha"] != revision:
                raise ValueError(repo)
            entries = {entry["rfilename"]: entry for entry in info["siblings"]}
            pending.extend(pool.submit(download, (repo, revision, entries[name])) for name in files)
        for task in pending:
            task.result()
