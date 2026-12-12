# 夜間偵察 / Night Patrol

`night-patrol-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

132 BPM、ニ短調、4/4拍子、約29.09秒の16小節ループです。低いギターリフの隙間に、左右からベルの分散和音が入ります。5小節目から弦を重ね、後半はギターを1オクターブ上にも重ねました。8小節ごとのタムの連打で次のフレーズを導きます。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs night-patrol
ffmpeg -i night-patrol.wav -af volume=-2.7dB -c:a libvorbis -q:a 3 night-patrol-theme.ogg
```
