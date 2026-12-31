#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "${1:-wasm}" in
  native) c++ -O3 -std=c++17 -ffp-contract=off -fPIC -shared live.cpp -o live.so ;;
  wasm)
    uv run --no-project --with ziglang==0.14.1 python -m ziglang c++ \
      -target wasm32-wasi -std=c++17 -O3 -ffp-contract=off -fno-exceptions \
      -mexec-model=reactor -Wl,--export=coefficients -Wl,--export=population \
      -Wl,--export=particles -Wl,--export=parents -Wl,--export=selection \
      -Wl,--export=start -Wl,--export=advance -Wl,--export=edit -Wl,--export=communicating -Wl,--strip-all \
      pages/runtime.cpp -o tissue.wasm
    ;;
  *) echo 'Use sh build.sh wasm or sh build.sh native' >&2; exit 2 ;;
esac
