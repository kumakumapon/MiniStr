# 波間の通信 / Wave Signal

`wave-signal-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

付点四分音符＝108 BPM、ト長調基調、6/8拍子、約17.78秒の16小節ループです。前半3つの8分音符で金管が呼びかけ、後半はフルートが音を逆順に返します。4小節ごとにハープが3拍で動き、行進の2拍と重なります。9小節目からチャイム、最後の4小節には合唱が加わります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -5.0 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs wave-signal
ffmpeg -i wave-signal.wav -af volume=-4.35dB -c:a libvorbis -q:a 3 -fflags +bitexact wave-signal-theme.ogg
```
