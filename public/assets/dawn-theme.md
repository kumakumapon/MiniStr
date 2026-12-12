# 暁 / Dawn

`dawn-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

136 BPM、ニ長調、4/4拍子、約28.24秒の16小節ループです。冒頭4小節はフルートとホルンが左右で応じ、ハープが2オクターブを往復します。5小節目から行進のリズム、9小節目から弦と重なる合唱が入ります。最終小節で合唱のレがド♯に下がり、冒頭のニ長調へ戻ります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.8 LUFS、トゥルーピークは -4.8 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs dawn
ffmpeg -i dawn.wav -af volume=-4.0dB -c:a libvorbis -q:a 3 -fflags +bitexact dawn-theme.ogg
```
