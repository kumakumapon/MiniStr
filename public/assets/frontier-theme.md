# 行進 / Frontier

`frontier-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

144 BPM、ニ短調、4/4拍子、約26.67秒の16小節ループです。冒頭は低い金管が階段状に上がり、付点の主題を支えます。5〜8小節目は太鼓の音量を抑えて横笛に主題を受け渡します。後半は金管の返しに合唱が加わり、弦の細かい刻みと左右のハープがスネアロールまで続きます。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -4.4 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs frontier
ffmpeg -i frontier.wav -af volume=-3.8dB -c:a libvorbis -q:a 3 -fflags +bitexact frontier-theme.ogg
```
