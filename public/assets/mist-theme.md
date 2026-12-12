# 霧 / Mist

`mist-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

132 BPM、ヘ長調系、4/4拍子、約29.09秒の16小節ループです。冒頭のチェレスタに、左右を揺れるエレクトリックピアノの分散和音とフルートを重ねます。中盤は行進のリズムと金管が前に出ます。9〜14小節目には言葉のない合唱が膨らみ、最後の2小節は静かな旋律へ戻ります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -3.8 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs mist
ffmpeg -i mist.wav -af volume=-2.9dB -c:a libvorbis -q:a 3 -fflags +bitexact mist-theme.ogg
```
