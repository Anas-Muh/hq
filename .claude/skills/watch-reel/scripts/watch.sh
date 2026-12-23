#!/usr/bin/env bash
# Usage: watch.sh <url-or-video-file> <output-dir> [sheet-fps] [start-seconds] [duration-seconds]
# Downloads a public video (or takes a local file) and writes contact sheets of its frames.
set -euo pipefail
src=${1:?url or file}; out=${2:?output dir}; fps=${3:-4}; start=${4:-0}; dur=${5:-}
mkdir -p "$out"; out=$(cd "$out" && pwd)
if [ -f "$src" ]; then
  video=$(realpath "$src")
else
  video="$out/video.mp4"
  if [ ! -f "$video" ]; then
    venv="${XDG_CACHE_HOME:-$HOME/.cache}/watch-reel-venv"
    [ -x "$venv/bin/yt-dlp" ] || { python3 -m venv "$venv"; "$venv/bin/pip" install -q -U --pre "yt-dlp[default,curl-cffi]"; }
    timeout 120 "$venv/bin/yt-dlp" --no-playlist --write-info-json --merge-output-format mp4 --remux-video mp4 -o "$out/video.%(ext)s" -- "$src"
  fi
fi
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of compact "$video"
rm -f "$out"/sheet_*.jpg
args=(-ss "$start"); [ -z "$dur" ] || args+=(-t "$dur")
# Frames read left to right, top to bottom; frame n is at start + n/fps seconds.
ffmpeg -v error "${args[@]}" -i "$video" -vf "fps=$fps,scale=270:-2,tile=6x3:padding=4" -q:v 3 "$out/sheet_%02d.jpg"
ls "$out"
