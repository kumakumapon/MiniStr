# 蒼雷（アレンジ1）

148 BPM、ホ短調、4/4拍子、16小節、約25.95秒のループ。低いギターの刻みに休符を挟み、裏拍のキックとリードの掛け合いを際立たせた。

左右のギターはピッキングの時刻と音程を少しずらしている。後半はコードの位置を上げ、旋律の下にもう1オクターブ重ねる。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`rock-blue-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約339.8 KiB。配布ファイルの統合ラウドネスは -16.7 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs rock-blue
ffmpeg -i rock-blue.wav -af volume=-5.3dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact rock-blue-theme.ogg
```
