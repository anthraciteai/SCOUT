import json
from pathlib import Path

base = Path("/data/vault/users/ken/resume")
print("pointer", (base / "tags.json").read_text()[:200])
vs = sorted((base / "v").glob("*/tags.json"), key=lambda p: p.stat().st_mtime, reverse=True)
for p in vs[:5]:
    d = json.loads(p.read_text())
    phrases = d.get("phrases") or []
    print(p.parent.name, "n=", len(phrases), "src=", d.get("source"), "sample=", phrases[:10])
