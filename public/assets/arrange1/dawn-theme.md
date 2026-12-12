# 暁（アレンジ1）

136 BPM、ニ長調、4/4拍子、16小節、約28.24秒のループ。金管のロングトーンの下で、ハープが分散和音を駆け上がり、もう一本の金管が追いかける。

前半は偶数小節だけ金管が応答し、後半は弦とハープの音量を上げて毎小節応答する。最後はスネアの連打から冒頭のニ長調へ戻る。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`dawn-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約370.3 KiB。配布ファイルの統合ラウドネスは -16.8 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs dawn
ffmpeg -i dawn.wav -af volume=-4.5dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact dawn-theme.ogg
```
