#!/bin/sh
# 画面を撮るときの日本語フォント（Noto Sans JP、SIL Open Font License）を入れる（GitHub Actions 用）
# apt の配布元は応答が無いことが続いたので、版を固定した GitHub の配布元から直接取る
set -e
folder="$HOME/.local/share/fonts"
mkdir -p "$folder"
for weight in Regular Bold; do
  curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 60 \
    -o "$folder/NotoSansJP-$weight.otf" "https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/JP/NotoSansJP-$weight.otf"
done
fc-cache -f "$folder"
fc-list :lang=ja | grep -q NotoSansJP
