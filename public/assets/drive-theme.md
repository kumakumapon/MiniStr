# 疾走 / Drive

`drive-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

156 BPM、イ短調、4/4拍子、約24.62秒の16小節ループです。四つ打ちに16分音符のシンセベースを合わせ、金管主題を付点8分遅れでシンセが追います。7〜8小節目はハーフタイムでエレクトリックピアノの跳ねるリズムを際立たせ、後半は弦を広げて同じリズムをミュートギターに移します。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -4.1 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs drive
ffmpeg -i drive.wav -af volume=-3.5dB -c:a libvorbis -q:a 3 -fflags +bitexact drive-theme.ogg
```
