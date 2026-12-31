"""Fetch the image model. Files already here are left alone."""

from pathlib import Path

from huggingface_hub import snapshot_download

# Apache 2.0, so the pictures can be used commercially. The bigger FLUX.2 models don't allow that.
folder = Path(__file__).resolve().parent / "models/flux2-klein-4b"
if not (folder / "READY").exists():
    snapshot_download(
        "black-forest-labs/FLUX.2-klein-4B",
        revision="e7b7dc27f91deacad38e78976d1f2b499d76a294",
        local_dir=folder,
        # The same weights again in one file, and sample pictures.
        ignore_patterns=["flux-2-klein-4b.safetensors", "*.jpg", "*.png"],
    )
    (folder / "READY").touch()
