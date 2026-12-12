# Night Patrol（夜間偵察）

MiniStr用のオリジナル曲。外部の楽曲・録音は使用せず、MiniStrと同じMITライセンスで配布する。

- 4/4拍子、132 BPM。従来の短調の旋律を低いギターで弾く。後半は開いたパワーコードとオクターブ上の旋律を重ねる。
- 出力先で `node /path/to/scripts/generate-music.mjs night-patrol` を実行すると、16小節のループを生成する。
- `ffmpeg -i night-patrol.wav -af volume=-3.5dB -c:a libvorbis -q:a 3 night-patrol-theme.ogg` で書き出す。統合ラウドネスの計測値は −16.7 LUFS。
