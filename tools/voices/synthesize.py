"""Offline JP-Extra recording session. Never reads original game audio or account data."""
import argparse
import hashlib
import json
import os
import time
import zlib

from catalog import collect, pronunciation
from models import LAB, MODELS

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["OPEN_JTALK_DICT_DIR"] = str(MODELS / "open_jtalk_dic_utf_8-1.11")
os.environ.setdefault("HF_HOME", str(LAB / "cache"))
os.environ.setdefault("NUMBA_CACHE_DIR", str(LAB / "cache" / "numba"))

import numpy as np
import soundfile as sf
from scipy import signal
import torch
from style_bert_vits2.constants import Languages
from style_bert_vits2.models.hyper_parameters import HyperParameters
from style_bert_vits2.models.infer import get_net_g, infer
from style_bert_vits2.nlp import bert_models

BERT = MODELS / "ku-nlp/deberta-v2-large-japanese-char-wwm"
JVNV = MODELS / "litagin/style_bert_vits2_jvnv"
BANKS = [JVNV / "jvnv-F1-jp", JVNV / "jvnv-F2-jp", MODELS / "zgock/style-bert-vits2-zonoko-cc0/zonoko"]

# Master pitch, in semitones relative to the original gift voices. Stretch the
# underlying VITS utterance before resampling so the delivery keeps its tempo.
OFFSET = 1.5
MASTER = "presence-v2"

# F1 / F2 / Zonoko, playback pitch ratio, duration, emotional strength.
# The speed is compensated during inference, so pitch and speech rate can vary separately.
CAST = {
    "1001": ((.82, .00, .18),  .982,  .95, .74),
    "1002": ((.00, 1.0, .00),  .940,  .96, .55),
    "1003": ((.30, .00, .70), 1.010, 1.02, .61),
    "1014": ((.00, .70, .30), 1.012,  .91, .88),
    "1007": ((.55, .12, .33),  .926,  .99, .55),
    "1004": ((1.0, .00, .00),  .885, 1.02, .47),
    "1009": ((.00, .74, .26),  .874,  .99, .63),
    "1029": ((.06, .16, .78),  .969, 1.00, .62),
    "1042": ((.49, .00, .51), 1.045,  .94, .91),
    "1012": ((.28, .72, .00),  .958,  .90, .56),
    "1013": ((.00, .00, 1.0), 1.097,  .94, .90),
    "1015": ((.72, .28, .00),  .862,  .88, .77),
}
STYLE = {
    "normal": (0, 0, 1), "smile": (4, .43, .99), "shy": (4, .12, 1.045),
    "sad": (5, .57, 1.04), "anger": (1, .48, .97), "surprise": (6, .46, .98),
}
OUTPUT = LAB / "takes"
# Preserve the reviewed variants when reconstructing the recording directory.
PREFERRED_TAKES = {
    "B1014": 2, "C047-3": 2, "C219-1": 2, "C222-1": 2,
    "C029-3": 3, "C034-3": 3, "C020-1": 4, "C040-2": 4, "C190-1": 4,
    "C067-2": 5, "C075-1": 5, "C110-2": 5, "C128-3": 5, "C176-1": 5, "C214-2": 5, "C219-3": 5,
    "C078-1": 6, "C236-1": 6, "C228-3": 7, "C234-2": 7, "C199-3": 8, "B1007": 20,
}
STRETCH = {
    "C067-2": 1.08, "C075-1": 1.12, "C078-1": .96, "C110-2": 1.07,
    "C128-3": 1.09, "C176-1": 1.09, "C199-3": 1.06, "C214-2": 1.16,
    "C219-3": 1.09, "C228-3": 1.05, "C234-2": 1.08, "C236-1": 1.07,
}


def delivery(line):
    style, strength, pace = STYLE[line["mood"]]
    return style, strength, pace * STRETCH.get(line["id"], 1)


class Studio:
    def __init__(self):
        if not (BERT / "model.safetensors").is_file():
            raise FileNotFoundError("Run models.py before rendering")
        bert_models.load_model(Languages.JP, str(BERT))
        bert_models.load_tokenizer(Languages.JP, str(BERT))
        self.models = []
        self.styles = []
        for path in BANKS:
            hps = HyperParameters.load_from_json(path / "config.json")
            assert hps.data.sampling_rate == 44100 and hps.version.endswith("JP-Extra")
            network = get_net_g(str(next(path.glob("*.safetensors"))), hps.version, "cpu", hps)
            self.models.append(network.state_dict())
            self.styles.append(np.load(path / "style_vectors.npy", allow_pickle=False))
        self.net = network
        self.hps = hps
        # Keep the reference weights immutable when loading the next partner's blend.
        self.models[-1] = {k: v.clone() for k, v in self.models[-1].items()}

    def set_partner(self, unit):
        weights, self.pitch, self.duration, self.strength = CAST[unit]
        self.pitch *= 2 ** (OFFSET / 12)
        assert abs(sum(weights) - 1) < 1e-6
        mixed = {}
        for name, value in self.models[0].items():
            if value.is_floating_point():
                mixed[name] = sum(bank[name] * w for bank, w in zip(self.models, weights) if w)
            else:
                mixed[name] = value
        self.net.load_state_dict(mixed, strict=True)
        self.neutral = sum(x[0] * w for x, w in zip(self.styles, weights))
        # Zonoko's lettered clusters do not correspond to JVNV emotion IDs.
        self.feeling = sum((x - x[0]) * w for x, w in zip(self.styles[:2], weights[:2]))

    def speak(self, line, take):
        style, amount, pace = delivery(line)
        seed = zlib.crc32(f"{line['id']}/{take}".encode())
        torch.manual_seed(seed)
        np.random.seed(seed)
        return infer(
            text=pronunciation(line["ja"]),
            style_vec=self.neutral + self.feeling[style] * amount * self.strength,
            sdp_ratio=.16, noise_scale=.52, noise_scale_w=.64,
            length_scale=self.duration * self.pitch * pace, sid=0, language=Languages.JP,
            hps=self.hps, net_g=self.net, device="cpu",
        )


def master(raw, pitch, short=False):
    """Short fades, conservative loudness matching and headroom for MP3."""
    rate = 44100
    x = signal.sosfilt(signal.butter(2, 65, "highpass", fs=rate, output="sos"), raw)
    x = signal.resample_poly(x, 1000, round(pitch * 1000))
    # Reduce the low-mid veil slightly, with a gentle presence lift above 3 kHz.
    x -= .11 * signal.sosfilt(signal.butter(2, [170, 420], "bandpass", fs=rate, output="sos"), x)
    x += .13 * signal.sosfilt(signal.butter(1, 3000, "highpass", fs=rate, output="sos"), x)
    frame = rate // 100
    rms = np.sqrt(np.mean(x[:len(x)//frame*frame].reshape(-1, frame)**2, axis=1))
    if not np.isfinite(rms).all() or np.max(rms) < .003:
        raise ValueError("No usable speech")
    edge = np.flatnonzero(rms > rms.max() * .01)
    x = x[max(0, edge[0]-9)*frame:(edge[-1]+16)*frame]
    active = rms[rms > rms.max() * .07]
    x *= min(.90 / np.max(np.abs(x)), (.092 if short else .103) / np.sqrt(np.mean(active**2)))
    x[:frame] *= np.linspace(0, 1, frame)
    x[-2*frame:] *= np.linspace(1, 0, 2*frame)
    x = np.pad(x, (3*frame, 7*frame))
    if not (.24 if short else 1) < len(x) / rate < (4 if short else 18):
        raise ValueError(f"Unusual duration {len(x)/rate:.2f}s")
    return x


def fingerprint(line, take):
    config = (line["id"], pronunciation(line["ja"]), CAST[line["unit"]], delivery(line), take,
              MASTER, OFFSET, line.get("short", False))
    return hashlib.sha256(json.dumps(config).encode()).hexdigest()


def record(studio, line, take, output=None):
    key = line["id"]
    path = (output or OUTPUT) / f"{key}.mp3"
    meta = path.with_suffix(".json")
    previous = json.loads(meta.read_bytes()) if meta.exists() else {}
    if take is None:
        take = previous.get("take", PREFERRED_TAKES.get(key, 1))
    signature = fingerprint(line, take)
    if (path.exists() and previous.get("signature") == signature
            and previous.get("sha256") == hashlib.sha256(path.read_bytes()).hexdigest()):
        return
    started = time.monotonic()
    samples = master(studio.speak(line, take), studio.pitch, line.get("short", False))
    temp = path.with_suffix(".tmp")
    sf.write(temp, samples, 44100, format="MP3", compression_level=.43)
    decoded, rate = sf.read(temp)
    level = float(np.sqrt(np.mean(decoded**2)))
    peak = float(np.max(np.abs(decoded)))
    if rate != 44100 or abs(len(decoded)-len(samples)) > 1152 or peak >= 1 or level < .012:
        raise ValueError(f"Invalid MP3 {key}: {rate}, peak={peak}, rms={level}")
    data = dict(signature=signature, take=take, ms=round(len(decoded) / 44.1),
                sha256=hashlib.sha256(temp.read_bytes()).hexdigest(), rms=level, peak=peak)
    temp.replace(path)
    meta.write_text(json.dumps(data), "utf8")
    print(key, data["ms"], "ms", round(time.monotonic()-started, 2), "s", flush=True)


@torch.inference_mode()
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--take", type=int, help="Use another seed. By default keep previously reviewed takes.")
    args = parser.parse_args()
    turns, _ = collect()
    wanted = args.ids or list(turns)
    if set(wanted) - turns.keys():
        parser.error("Unknown line ID")
    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    OUTPUT.mkdir(exist_ok=True)
    studio = Studio()
    for unit in CAST:
        keys = [k for k in wanted if turns[k]["unit"] == unit]
        if keys:
            studio.set_partner(unit)
            for key in sorted(keys):
                record(studio, turns[key], args.take)


if __name__ == "__main__":
    main()
