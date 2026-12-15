import json
import re
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from subprocess import SubprocessError
from uuid import uuid4

from voice import Converter, encode

HERE = Path(__file__).resolve().parent
PROJECT = Path(sys.argv[1]).resolve()
ART = HERE.parents[1] / "public" / "career"
SCRIPT = json.loads((PROJECT / "script.json").read_text(encoding="utf-8"))
CUES = {line["file"] for line in SCRIPT["lines"]}
TAKES = PROJECT / "takes"
APPROVED = PROJECT / "approved"
LOCK = threading.Lock()


def reference(actor):
    options = (ART / "voice").glob(f"{actor}-*.mp3")
    return max(options, key=lambda p: p.stat().st_size).read_bytes()


def convert(file, actor, strength, recording):
    if file not in CUES or not 0 <= actor < len(SCRIPT["actors"]) or not 0 <= strength <= 100:
        raise ValueError("Check the line and target voice.")
    take = uuid4().hex
    folder = TAKES / take
    folder.mkdir()
    (folder / "original").write_bytes(recording)
    meta = {"file": file, "actor": actor, "strength": strength}
    (folder / "line.json").write_text(json.dumps(meta))
    with LOCK:
        samples = model.render(recording, reference(actor), strength / 100)
    (folder / "converted.wav").write_bytes(encode(samples, "wav"))
    (folder / file).write_bytes(encode(samples, "mp3"))
    return {"take": take}


def approve(take):
    if not re.fullmatch("[a-f0-9]{32}", take):
        raise ValueError("Select a converted take.")
    folder = TAKES / take
    file = json.loads((folder / "line.json").read_text())["file"]
    if file not in CUES:
        raise ValueError("The script has changed. Select a current line.")
    temporary = APPROVED / (take + ".tmp")
    temporary.write_bytes((folder / file).read_bytes())
    temporary.replace(APPROVED / file)
    return {"file": file}


class Booth(BaseHTTPRequestHandler):
    def send(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(data)

    def json(self, data, status=200):
        self.send(json.dumps(data).encode(), "application/json", status)

    def do_GET(self):
        if self.headers.get("Host") != host:
            return self.send_error(403)
        if self.path == "/":
            return self.send((HERE / "index.html").read_bytes(), "text/html; charset=utf-8")
        if self.path == "/script":
            done = sorted(p.name for p in APPROVED.glob("*.mp3") if p.name in CUES)
            return self.json({**SCRIPT, "done": done, "folder": str(APPROVED)})
        if re.fullmatch(r"/actor([0-9]|1[0-2])\.webp", self.path):
            return self.send((ART / self.path[1:]).read_bytes(), "image/webp")
        if re.fullmatch(r"/take/[a-f0-9]{32}", self.path):
            wav = TAKES / self.path[6:] / "converted.wav"
            if wav.is_file():
                return self.send(wav.read_bytes(), "audio/wav")
        file = self.path.rsplit("/", 1)[-1]
        if file in CUES and self.path in ("/guide/" + file, "/approved/" + file):
            path = (APPROVED if self.path.startswith("/approved/") else ART / "voice") / file
            if path.exists():
                return self.send(path.read_bytes(), "audio/mpeg")
        self.send_error(404)

    def do_POST(self):
        if self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host:
            return self.send_error(403)
        try:
            if self.path.startswith("/approve/"):
                return self.json(approve(self.path[9:]))
            if not self.path.startswith("/convert/"):
                return self.send_error(404)
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 32 * 1024 * 1024:
                raise ValueError("Select an audio file under 32 MB.")
            file, actor, strength = self.path[9:].split("/")
            self.json(convert(file, int(actor), int(strength), self.rfile.read(length)))
        except (ValueError, SubprocessError, OSError) as exc:
            message = str(exc) if isinstance(exc, ValueError) else "Check your audio format and available disk space."
            self.json({"error": message}, 400)
        except Exception:
            self.json({"error": "Conversion failed. Try a short, clean take."}, 500)


if __name__ == "__main__":
    for directory in (TAKES, APPROVED, PROJECT / "models"):
        directory.mkdir(exist_ok=True)
    model = Converter(PROJECT / "models")
    with ThreadingHTTPServer(("127.0.0.1", 0), Booth) as server:
        host = f"127.0.0.1:{server.server_port}"
        print(f"Voice booth ready at http://{host}/", flush=True)
        if "--no-open" not in sys.argv:
            webbrowser.open(f"http://{host}/")
        server.serve_forever()
