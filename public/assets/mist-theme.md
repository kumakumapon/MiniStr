# 霧 / Mist

`mist-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

132 BPM、ヘ長調系、4/4拍子、約29.09秒の16小節ループです。残響するチェレスタ風の音色に弦の和音を重ね、最初の4小節は打楽器を抑えます。中盤で行進のリズムと金管が入り、後半は裏拍にホルンが応えます。最後の2小節で再び静まります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs mist
ffmpeg -i mist.wav -af volume=-2.9dB -c:a libvorbis -q:a 3 mist-theme.ogg
```
