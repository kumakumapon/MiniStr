# Wave Signal（波間の通信）

MiniStr用のオリジナル曲。外部の楽曲・録音は使用せず、MiniStrと同じMITライセンスで配布する。

- 6/8拍子、付点四分音符＝108 BPM。従来の旋律を金管の掛け合いに移し、低音とスネアで2拍の行進を支える。
- 出力先で `node /path/to/scripts/generate-music.mjs wave-signal` を実行すると、16小節のループを生成する。
- `ffmpeg -i wave-signal.wav -af volume=-2.6dB -c:a libvorbis -q:a 3 wave-signal-theme.ogg` で書き出す。統合ラウドネスの計測値は −16.7 LUFS。
