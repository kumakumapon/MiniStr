# 夜間偵察（アレンジ1）

132 BPM、ニ短調、4/4拍子、16小節、約29.09秒のループ。前半は低いギターと間を空けたスネアで忍び寄り、後半でオクターブ上の旋律が加わる。

前半の短く切ったパワーコードを後半では長く響かせる。スネアも3拍目だけのハーフタイムから2拍目と4拍目のバックビートに移る。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`night-patrol-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約373.2 KiB。配布ファイルの統合ラウドネスは -16.9 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs night-patrol
ffmpeg -i night-patrol.wav -af volume=-3.6dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact night-patrol-theme.ogg
```
