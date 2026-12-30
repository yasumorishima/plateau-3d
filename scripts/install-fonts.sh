#!/bin/sh
# 画面を撮るときの日本語フォントを入れる（GitHub Actions 用）。配布元の応答が無いときは、打ち切って取り直す
for attempt in 1 2 3 4; do
  sudo timeout -k 10 60 apt-get -o Acquire::http::Timeout=15 -o Acquire::Retries=2 update -qq
  sudo timeout -k 10 90 apt-get -o Acquire::http::Timeout=15 -o Acquire::Retries=2 install -y -qq --no-install-recommends fonts-noto-cjk && exit 0
  echo "::warning::日本語フォントを取れませんでした（$attempt 回目）"
  sleep 10
done
exit 1
