import hashlib
import subprocess
import urllib.request
from functools import lru_cache
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import onnxruntime as ort

RATE = 22050
BASE = "https://huggingface.co/moonbox-dev/OpenVoiceV2-ONNX/resolve/1be2e319a10a88ff2d268eb1ec2977740df729f2/fp16/"
HASHES = {
    "converter": "22a79ab872d1fd3b9da5853f7725b97fddac1a6eee18f8478ea5d010973fa4c3",
    "ref_encoder": "50742432520f98aabe70148674109fbe66a33f3a73fa5cd014edd600830b6321",
}


def weights(folder, name):
    path = folder / (name + ".onnx")
    if path.exists():
        data = path.read_bytes()
    else:
        print("Downloading", path.name, flush=True)
        with urllib.request.urlopen(BASE + path.name, timeout=120) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != HASHES[name]:
        raise ValueError(f"Unexpected model checksum for {path.name}")
    if not path.exists():
        path.write_bytes(data)
    return data


def ffmpeg(data, *args):
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-protocol_whitelist", "pipe", *args, "pipe:1"]
    return subprocess.run(command, input=data, capture_output=True, check=True, timeout=30).stdout


def decode(data):
    pcm = ffmpeg(data, "-i", "pipe:0", "-t", "31", "-ac", "1", "-ar", str(RATE), "-f", "f32le")
    samples = np.frombuffer(pcm, dtype="<f4")
    if not RATE // 3 < samples.size <= RATE * 30:
        raise ValueError("Choose a take between a third of a second and 30 seconds.")
    peak = np.max(np.abs(samples))
    if not np.isfinite(peak) or peak < 0.003:
        raise ValueError("No clear audio. Check the input level.")
    return samples * (0.9 / peak)


def encode(samples, kind):
    codec = ["-c:a", "pcm_s16le"] if kind == "wav" else ["-b:a", "96k"]
    return ffmpeg(samples.astype("<f4").tobytes(), "-f", "f32le", "-ar", str(RATE), "-ac", "1",
                  "-i", "pipe:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=9", "-ar", str(RATE), *codec, "-f", kind)


def spectrum(samples):
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(samples, 384, mode="reflect"), 1024)[::256]
    power = np.abs(np.fft.rfft(frames * np.hanning(1025)[:-1])) ** 2
    return np.sqrt(power + 1e-6).astype("float32")[None, :, :]


class Converter:
    def __init__(self, folder):
        options = ort.SessionOptions()
        options.intra_op_num_threads = 3
        self.models = {key: ort.InferenceSession(weights(folder, key), options, providers=["CPUExecutionProvider"])
                       for key in HASHES}

    def embed(self, frames):
        return self.models["ref_encoder"].run(None, {"spec": frames})[0][:, :, None]

    @lru_cache(maxsize=16)
    def target(self, reference):
        return self.embed(spectrum(decode(reference)))

    def render(self, take, reference, strength):
        samples = decode(take)
        frames = spectrum(samples)
        source = self.embed(frames)
        color = source + strength * (self.target(reference) - source)
        noise = np.random.default_rng(42).standard_normal((1, 192, frames.shape[1]), dtype=np.float32)
        inputs = {"spec": frames.transpose(0, 2, 1), "noise": noise, "src_se": source, "tgt_se": color}
        result = self.models["converter"].run(None, inputs)[0][0, 0]
        if not np.isfinite(result).all() or np.max(np.abs(result)) < 0.001:
            raise ValueError("Conversion gave no audio. Try a cleaner take.")
        return result
