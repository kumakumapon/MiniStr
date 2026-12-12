# 行進（アレンジ1）

144 BPM、ニ短調、4/4拍子、16小節、約26.67秒のループ。ホルンの付点リズムに、低弦が16分音符を3＋3＋2に区切って応える。

旋律が伸びるところにもう一本の金管を入れ、8小節目と16小節目の最後の1拍は低弦を休ませてタムとスネアのロールを前に出す。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`frontier-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約352.4 KiB。配布ファイルの統合ラウドネスは -16.5 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs frontier
ffmpeg -i frontier.wav -af volume=-4.4dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact frontier-theme.ogg
```
