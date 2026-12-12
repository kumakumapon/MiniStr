# 烈火（アレンジ1）

160 BPM、ニ短調、4/4拍子、16小節、約24.00秒のループ。短く切ったギターを2音ずつ畳みかけ、跳ねるキックで次の拍に飛び込む。

前半の四分音符のリードを後半では少し前にずらし、長く鳴らすパワーコードに重ねる。8小節ごとに高いタムから低いタムへ回す。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`rock-red-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約326.2 KiB。配布ファイルの統合ラウドネスは -16.6 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs rock-red
ffmpeg -i rock-red.wav -af volume=-4.9dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact rock-red-theme.ogg
```
