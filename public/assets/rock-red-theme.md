# 烈火 / Blaze

`rock-red-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

160 BPM、ニ短調基調、4/4拍子、24秒の16小節ループです。リードギターの音程を滑らかに持ち上げ、7〜8小節目はギターの刻みを減らして左右のホルンを聴かせます。後半の主題は2本のギターが主に3度の音程で重なり、終わりに1オクターブ離れた音で揃います。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS、トゥルーピークは -5.4 dBTP です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs rock-red
ffmpeg -i rock-red.wav -af volume=-5.1dB -c:a libvorbis -q:a 3 -fflags +bitexact rock-red-theme.ogg
```
