"""Fetch the browser model files used by the saved-audio check."""

import hashlib
import shutil
import tarfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".model-work"
MODELS = ROOT / "web" / "assets" / "models"
SHERPA = "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.7/"
SHRUTI_COMMIT = "dc06b81e93a368487118324788a3bede23530dfc"


def download(name, url, expected):
    destination = CACHE / name
    if destination.exists():
        with destination.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() == expected:
                return destination

    partial = destination.with_suffix(".part")
    with urlopen(url, timeout=60) as response, partial.open("wb") as output:
        shutil.copyfileobj(response, output)
    with partial.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            partial.unlink()
            raise ValueError(f"Checksum mismatch for {name}")
    partial.replace(destination)
    return destination


def unpack(archive, destination, files):
    destination.mkdir(parents=True, exist_ok=True)
    remaining = set(files)
    with tarfile.open(archive, "r|bz2") as bundle:
        for entry in bundle:
            name = Path(entry.name).name
            if name in remaining and entry.isfile():
                with bundle.extractfile(entry) as source, (destination / name).open("wb") as output:
                    shutil.copyfileobj(source, output)
                remaining.remove(name)
    if remaining:
        raise ValueError(f"Missing files in {archive.name}: {', '.join(sorted(remaining))}")


def main():
    CACHE.mkdir(exist_ok=True)
    shruti = MODELS / "shruti"
    shruti.mkdir(parents=True, exist_ok=True)
    model = download(
        "shruti.cact",
        "https://huggingface.co/udgamlabs/Shruti/resolve/98e3084974a3db7fea42062009b18effc33ec5c5/shruti.cact",
        "b189e954aaed4a9fd41acbad3ac05e486381e96325b22a4c695b9ea5153d7065",
    )
    runtime = download(
        "shruti-source.zip", f"https://codeload.github.com/udgamlabs/shruti/zip/{SHRUTI_COMMIT}",
        "c6c6e2c62c2eeb155ebac9b7118e85d1bde10708f165895aeb249ec36425478b",
    )
    shutil.copyfile(model, shruti / model.name)
    with ZipFile(runtime) as archive:
        for name in ("needle.js", "needle.wasm", "LICENSE.txt", "NOTICE.txt"):
            member = f"shruti-{SHRUTI_COMMIT}/examples/browser/needle/{name}"
            (shruti / name).write_bytes(archive.read(member))
    print("Ready: shruti")

    for archive_name, release_name, digest, directory, runtime_name, wrapper in (
        ("zipformer.tar.bz2", "en-asr-zipformer",
         "21559527d65f7674a45834870e4f51b0af14be27d4de1043aa6f576d9b426acc",
         "zipformer", "sherpa-onnx-wasm-main-asr", "sherpa-onnx-asr.js"),
        ("diarization.tar.bz2", "speaker-diarization",
         "f197725498893010a8da8f18c62ee67c62ed7294ab33d68a0b182211fcba0b7d",
         "diarization", "sherpa-onnx-wasm-main-speaker-diarization",
         "sherpa-onnx-speaker-diarization.js"),
    ):
        url = SHERPA + f"sherpa-onnx-wasm-simd-v1.13.7-{release_name}.tar.bz2"
        archive = download(archive_name, url, digest)
        unpack(archive, MODELS / directory, [
            wrapper, *(f"{runtime_name}.{extension}" for extension in ("js", "wasm", "data")),
        ])
        print(f"Ready: {directory}")


if __name__ == "__main__":
    main()
