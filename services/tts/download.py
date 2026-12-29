"""Fetch the Kokoro model and the studio's voices. Files already here are left alone."""

import json
import sys
from pathlib import Path

from huggingface_hub import hf_hub_download

REPO = "hexgrad/Kokoro-82M"
voices = json.loads((Path(__file__).resolve().parents[2] / "packages/core/src/kokoro.json").read_text())
fetched = 0
for name in ["config.json", "kokoro-v1_0.pth", *(f"voices/{v['id']}.pt" for v in voices if "mix" not in v)]:
    try:
        hf_hub_download(REPO, name, local_files_only=True)
    except FileNotFoundError:
        print(f"downloading {name}", file=sys.stderr)
        hf_hub_download(REPO, name)
        fetched += 1
print(f"{fetched} files downloaded" if fetched else "already downloaded")
