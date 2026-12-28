import base64
import difflib
import json
import re
import shutil
import subprocess
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKUP_ROOT = ROOT / ".studio-backups"
ALLOWED_JSON = {
    "site.config.json": ROOT / "data" / "site.config.json",
    "projects.json": ROOT / "data" / "projects.json",
    "tbdname.json": ROOT / "data" / "tbdname.json",
    "resume.json": ROOT / "data" / "resume.json",
}
CORE_FILES = [
    ROOT / "index.html",
    ROOT / "preview.html",
    ROOT / "styles.css",
    ROOT / "app.js",
    ROOT / "editor.html",
    ROOT / "studio-server.py",
]
ALLOWED_EXT = {
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".svg",
    ".pdf", ".doc", ".docx", ".txt", ".rtf", ".odt", ".zip",
}


def safe_segment(val: str, fallback: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", (val or "").strip()).strip("-")
    return cleaned or fallback


def copy_tree_filtered(src: Path, dst: Path):
    if not src.exists():
        return
    for p in src.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(src)
        target = dst / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, target)


def write_snapshot(snap_id: str, include_core: bool = True, include_assets: bool = True):
    snap_dir = BACKUP_ROOT / snap_id
    snap_dir.mkdir(parents=True, exist_ok=True)

    for key, path in ALLOWED_JSON.items():
        if path.exists():
            shutil.copy2(path, snap_dir / key)

    if include_core:
        core_dir = snap_dir / "core"
        core_dir.mkdir(parents=True, exist_ok=True)
        for cf in CORE_FILES:
            if cf.exists():
                shutil.copy2(cf, core_dir / cf.name)

    if include_assets:
        copy_tree_filtered(ROOT / "data", snap_dir / "data")
        copy_tree_filtered(ROOT / "assets", snap_dir / "assets")


def list_snapshots():
    if not BACKUP_ROOT.exists():
        return []
    snaps = []
    for d in sorted(BACKUP_ROOT.iterdir(), reverse=True):
        if not d.is_dir():
            continue
        files = [str(p.relative_to(d)) for p in d.rglob("*") if p.is_file()]
        snaps.append({"id": d.name, "files": files[:40], "count": len(files)})
    return snaps[:40]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _json(self, code: int, payload: dict):
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/backups"):
            return self._json(200, {"ok": True, "snapshots": list_snapshots()})
        return super().do_GET()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8", errors="replace")

        if self.path == "/api/save":
            try:
                data = json.loads(raw)
                key = data.get("file")
                if key not in ALLOWED_JSON:
                    return self._json(400, {"ok": False, "error": f"Unknown file: {key}"})
                content = data.get("content")
                parsed = json.loads(content) if isinstance(content, str) else content
                target = ALLOWED_JSON[key]
                target.parent.mkdir(parents=True, exist_ok=True)

                snap_id = data.get("snapshotId") or time.strftime("%Y%m%d-%H%M%S")
                include_core = bool(data.get("includeCore", True))
                include_assets = bool(data.get("includeAssets", True))
                write_snapshot(snap_id, include_core=include_core, include_assets=include_assets)

                old_text = target.read_text(encoding="utf-8") if target.exists() else ""
                new_text = json.dumps(parsed, indent=2) + "\n"
                target.write_text(new_text, encoding="utf-8")
                diff = "".join(
                    difflib.unified_diff(
                        old_text.splitlines(keepends=True),
                        new_text.splitlines(keepends=True),
                        fromfile=f"before/{key}",
                        tofile=f"after/{key}",
                        n=2,
                    )
                )
                return self._json(
                    200,
                    {
                        "ok": True,
                        "saved": str(target.relative_to(ROOT)),
                        "snapshotId": snap_id,
                        "diff": diff,
                    },
                )
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)})

        if self.path == "/api/restore":
            try:
                data = json.loads(raw)
                snap_id = safe_segment(data.get("snapshotId", ""), "")
                snap_dir = BACKUP_ROOT / snap_id
                if not snap_id or not snap_dir.exists():
                    return self._json(404, {"ok": False, "error": "Snapshot not found"})

                restored = []
                for key, target in ALLOWED_JSON.items():
                    src = snap_dir / key
                    if src.exists():
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(src, target)
                        restored.append(key)

                core_dir = snap_dir / "core"
                if core_dir.exists():
                    for cf in CORE_FILES:
                        src = core_dir / cf.name
                        if src.exists():
                            shutil.copy2(src, cf)
                            restored.append(f"core/{cf.name}")

                assets_dir = snap_dir / "assets"
                if assets_dir.exists():
                    copy_tree_filtered(assets_dir, ROOT / "assets")
                    restored.append("assets/*")

                return self._json(200, {"ok": True, "snapshotId": snap_id, "restored": restored})
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)})

        if self.path == "/api/upload":
            try:
                data = json.loads(raw)
                raw_name = data.get("filename", "document.pdf")
                filename = safe_segment(raw_name, "document.pdf")
                ext = Path(filename).suffix.lower() or ".pdf"
                if ext not in ALLOWED_EXT:
                    return self._json(400, {"ok": False, "error": f"Unsupported extension: {ext}"})
                kind = data.get("target", "project")
                b64 = data.get("dataBase64", "")
                if "," in b64:
                    b64 = b64.split(",", 1)[1]
                blob = base64.b64decode(b64)

                if kind == "bg":
                    dest = ROOT / "assets" / "bg" / f"current{ext}"
                elif kind == "favicon":
                    dest = ROOT / "assets" / "projects" / "misc" / f"favicon{ext}"
                elif kind in ("resume", "docs"):
                    stem = safe_segment(Path(raw_name).stem, "document")
                    dest = ROOT / "assets" / "resume" / f"{stem}{ext}"
                else:
                    slug = safe_segment(data.get("slug", "misc"), "misc")
                    stem = safe_segment(Path(raw_name).stem, "cover")
                    dest = ROOT / "assets" / "projects" / slug / f"{stem}{ext}"

                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(blob)
                rel = "./" + dest.relative_to(ROOT).as_posix()
                return self._json(
                    200,
                    {"ok": True, "path": rel, "name": dest.name, "bytes": len(blob)},
                )
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)})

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