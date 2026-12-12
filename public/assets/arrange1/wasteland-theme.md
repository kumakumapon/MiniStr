# 荒野（アレンジ1）

144 BPM、ホ短調、4/4拍子、16小節、約26.67秒のループ。駆け足のベースに、口笛と指弾きギターの短いこだまが重なる。

ギターの低音と高音を交互に鳴らし、口笛は少し下から音をすくい上げる。後半は口笛の1オクターブ下でホルンを強め、太鼓で折り返す。

残響を冒頭に折り返し、両端の4ミリ秒だけ音量を滑らかに変えてループ時のクリックを抑えている。

## 音源と再生成

`wasteland-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約359.6 KiB。配布ファイルの統合ラウドネスは -16.7 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs wasteland
ffmpeg -i wasteland.wav -af volume=-4.2dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact wasteland-theme.ogg
```
