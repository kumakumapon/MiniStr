# 蒼雷 / Blue Thunder

`rock-blue-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

148 BPM、ホ短調基調、4/4拍子、約25.95秒の16小節ループです。歪んだギターが音を持ち上げて伸ばす間に、エレクトリックピアノが裏拍を縫います。7〜8小節目でドラムの刻みを半分に落とし、後半は開放的なパワーコードに弦とホルンを重ね、付点8分のエコーを右から返します。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -5.2 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs rock-blue
ffmpeg -i rock-blue.wav -af volume=-4.7dB -c:a libvorbis -q:a 3 -fflags +bitexact rock-blue-theme.ogg
```
