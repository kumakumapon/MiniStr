# 霧（アレンジ1）

132 BPM、ヘ長調を軸にした4/4拍子、16小節、約29.09秒のループ。左右に残るベルの余韻を聴かせ、後半から低い金管と細かな分散和音を前に出す。

ベルの倍音をわずかにずらし、付点8分音符ずつ遅らせて左右に返す。8小節目のタムを境に、分散和音は8分から16分へ、スネアは1小節1打から2打へ移る。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`mist-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約388.6 KiB。配布ファイルの統合ラウドネスは -17.1 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs mist
ffmpeg -i mist.wav -af volume=-3.6dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact mist-theme.ogg
```
