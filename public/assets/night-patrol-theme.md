# Night Patrol

`night-patrol-theme.ogg` は MiniStr 用のオリジナル音源です。外部の楽曲や録音サンプルは使用していません。リポジトリと同じ MIT ライセンスで配布します。

- 84 BPM、4/4拍子、8小節（約22.86秒）のループ
- 低い木管の短いフレーズとピチカート。休符を挟み、残響はループ境界を越えて折り返します。
- 生成は出力先で `node /path/to/scripts/generate-music.mjs night-patrol` を実行します。
- 書き出しは `ffmpeg -i night-patrol.wav -af volume=-7dB -c:a libvorbis -q:a 3 night-patrol-theme.ogg` を実行します。
