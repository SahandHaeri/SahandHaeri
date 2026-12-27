import json, os, subprocess, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ALLOWED = {
    "site.config.json": ROOT / "data" / "site.config.json",
    "projects.json": ROOT / "data" / "projects.json",
    "tbdname.json": ROOT / "data" / "tbdname.json",
    "resume.json": ROOT / "data" / "resume.json",
}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _json(self, code, payload):
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8", errors="replace")

        if self.path == "/api/save":
            try:
                data = json.loads(raw)
                target_key = data.get("file")
                content = data.get("content")
                if target_key not in ALLOWED:
                    return self._json(400, {"ok": False, "error": f"Unknown file: {target_key}"})
                parsed = json.loads(content) if isinstance(content, str) else content
                target = ALLOWED[target_key]
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps(parsed, indent=2) + "\n", encoding="utf-8")
                return self._json(200, {"ok": True, "saved": str(target.relative_to(ROOT))})
            except Exception as e:
                return self._json(500, {"ok": False, "error": str(e)})

        if self.path == "/api/push":
            bat = ROOT / "fix-and-push.bat"
            cmd = ["cmd.exe", "/c", str(bat)] if bat.exists() else [
                "powershell.exe", "-NoProfile", "-Command",
                "git add -A; git commit -m 'studio update' --allow-empty; git pull --rebase origin main; git push -u origin HEAD:main"
            ]
            proc = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, timeout=120)
            log = (proc.stdout or "") + ("\n--- STDERR ---\n" + proc.stderr if proc.stderr else "")
            return self._json(200, {"ok": proc.returncode == 0, "code": proc.returncode, "log": log.strip()})

        self._json(404, {"ok": False, "error": "Not found"})

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"Site Studio running at http://127.0.0.1:{port}/editor.html")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()