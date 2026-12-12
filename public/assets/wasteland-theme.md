# 荒野 / Wasteland

`wasteland-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

144 BPM、ホ短調、4/4拍子、約26.67秒の16小節ループです。息を吹き込む音とビブラートを付けた笛の下で、左のギターが低音と高音を交互に爪弾きます。3小節目から右のギターが裏拍を刻み、和音をかき鳴らす方向を変えます。終盤では笛の1オクターブ下に弦が重なります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.8 LUFS、トゥルーピークは -5.0 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs wasteland
ffmpeg -i wasteland.wav -af volume=-4.2dB -c:a libvorbis -q:a 3 -fflags +bitexact wasteland-theme.ogg
```
