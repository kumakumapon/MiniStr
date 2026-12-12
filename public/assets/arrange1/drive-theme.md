# 疾走（アレンジ1）

156 BPM、イ短調、4/4拍子、16小節、約24.62秒のループ。四つ打ちをいったん崩し、9小節目でシンセベースと金管が一緒に走り出す。

キックの頭はベースを休ませ、次の16分音符から刻む。7〜8小節目はキックをずらし、付点8分音符遅れの短いこだまを加える。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`drive-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約331.0 KiB。配布ファイルの統合ラウドネスは -16.7 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs drive
ffmpeg -i drive.wav -af volume=-4.2dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact drive-theme.ogg
```
