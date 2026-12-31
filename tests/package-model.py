"""Create a deterministic, self-contained download with no local build outputs."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

base = Path(__file__).resolve().parents[1] / "morphogenesis"
sources = """colony.js data/specimens.json data/response.bin data/tissue.wasm
model/README.md model/build.sh model/live.cpp model/pages/runtime.cpp
model/engine.py model/fit.py model/selection.csv model/run.mjs""".split()

with ZipFile(base / "model.zip", "w", compression=ZIP_DEFLATED) as archive:
    def write(name, data):
        info = ZipInfo("morphogenesis/" + name)
        archive.writestr(info, data, compress_type=ZIP_DEFLATED)

    write("package.json", '{"private":true,"type":"module"}\n')
    for name in sources:
        write(name, (base / name).read_bytes())
