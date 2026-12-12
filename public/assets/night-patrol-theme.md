# 夜間偵察 / Night Patrol

`night-patrol-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

132 BPM、ニ短調、4/4拍子、約29.09秒の16小節ループです。低いギターとベルの隙間に、左右からエレクトリックピアノが応えます。7〜8小節目だけはギターを休ませ、鍵盤がリフを引き継ぎます。タムの連打の後、2本のギターがオクターブで戻ります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -4.2 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs night-patrol
ffmpeg -i night-patrol.wav -af volume=-3.0dB -c:a libvorbis -q:a 3 -fflags +bitexact night-patrol-theme.ogg
```
