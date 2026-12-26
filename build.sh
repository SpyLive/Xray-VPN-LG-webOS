#!/bin/sh
set -eu
cd "$(dirname "$0")"
PY=$(command -v python3 || command -v python2 || command -v python)
exec "$PY" build.py "$@"
