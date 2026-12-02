# Wave Signal

`wave-signal-theme.ogg` は MiniStr 用のオリジナル音源です。外部の楽曲や録音サンプルは使用していません。リポジトリと同じ MIT ライセンスで配布します。

- 付点四分音符＝108 BPM、6/8拍子、16小節（約17.78秒）のループ
- 小節前半の木琴の短い旋律に後半の低音が応えます。残響はループ境界を越えて折り返します。
- 生成は出力先で `node /path/to/scripts/generate-music.mjs wave-signal` を実行します。
- 書き出しは `ffmpeg -i wave-signal.wav -af volume=-7dB -c:a libvorbis -q:a 3 wave-signal-theme.ogg` を実行します。
