# 戦闘曲（アレンジ1）

160 BPM、ニ短調、3.5秒の単発再生。金管の上昇に低音が短く応え、太鼓とスネアの連打から最後のニ短調へ着地する。

弦を伸ばしたまま、0.750秒・1.125秒・1.875秒・2.250秒に太鼓でアクセントを置く。2.625秒で最後の和音を鳴らし、末尾の220ミリ秒で残響ごと消音する。

戦闘開始時に冒頭から1回再生する。効果音は音源に混ぜず、Web Audio で映像に合わせて再生する。終了・スキップ時は手番曲の続きに戻る。

## 音源と再生成

`battle-theme.ogg` は MiniStr の v1.9.0 の旋律をもとに再編曲したオリジナル音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

Ogg Vorbis、44.1 kHz、ステレオ、約50.3 KiB。配布ファイルの統合ラウドネスは -17.5 LUFS です。

出力用ディレクトリで[生成スクリプト](../../../scripts/generate-music-arrange1.mjs)を実行し、FFmpeg で変換します。

```sh
node /path/to/scripts/generate-music-arrange1.mjs battle
ffmpeg -i battle.wav -af volume=-5.2dB -c:a libvorbis -q:a 3 -fflags +bitexact -flags:a +bitexact battle-theme.ogg
```
