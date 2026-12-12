# 波間の通信（アレンジ1）

付点四分音符＝108 BPM、ト長調、6/8拍子、16小節、約17.78秒のループ。左の金管に右の低い金管が答え、後半は高く澄んだ音が呼びかけに重なる。

1小節を3つずつに分け、前半に呼びかけ、後半に応答を置く。ベースの根音と五度、2拍目のスネアが揺れを支える。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`wave-signal-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約233.8 KiB。配布ファイルの統合ラウドネスは -16.8 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs wave-signal
ffmpeg -i wave-signal.wav -af volume=-3.7dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact wave-signal-theme.ogg
```
