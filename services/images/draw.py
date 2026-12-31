"""Draws pictures: a JSON list of {file, prompt, seed} comes in, and "done" goes out after each one."""

import json
import os
import sys
import time
from pathlib import Path

import torch
from diffusers import Flux2KleinPipeline

WAIT = 10
TRIES = 30

jobs = json.load(sys.stdin)
folder = Path(__file__).resolve().parent / "models" / sys.argv[1]
pipe = Flux2KleinPipeline.from_pretrained(folder, torch_dtype=torch.bfloat16, local_files_only=True)
# Only the half of the model that is working sits on the graphics card, so 12 GB is enough.
pipe.enable_model_cpu_offload()
pipe.set_progress_bar_config(disable=True)


def draw(prompt, seed):
    return pipe(
        prompt=prompt,
        width=832,
        height=1472,
        guidance_scale=1.0,
        num_inference_steps=4,
        generator=torch.Generator("cuda").manual_seed(seed),
    ).images[0]


for job in jobs:
    # A video and the editor can both ask for the same one.
    if os.path.exists(job["file"]):
        print("done", flush=True)
        continue
    for left in reversed(range(TRIES)):
        try:
            image = draw(job["prompt"], job["seed"])
            break
        except torch.OutOfMemoryError:
            # Something else, such as the story writer, is using the card. It is usually done soon.
            if not left:
                sys.exit("The graphics card's memory is full. Close other programs that use it, then try again.")
        torch.cuda.empty_cache()
        time.sleep(WAIT)
    # Under its real name only once it's whole.
    partial = f"{job['file']}.{os.getpid()}.partial"
    image.save(partial, "JPEG", quality=93)
    os.replace(partial, job["file"])
    print("done", flush=True)
