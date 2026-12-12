# 蒼雷 / Blue Thunder

`rock-blue-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

148 BPM、ホ短調基調、4/4拍子、約25.95秒の16小節ループです。裏拍のキックと厚いギターの刻みに、付点8分のリードと短いエコーが応えます。後半は広がる弦とホルンを重ね、最後は低いギターとタムのフィルで主題に戻ります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs rock-blue
ffmpeg -i rock-blue.wav -af volume=-4.9dB -c:a libvorbis -q:a 3 rock-blue-theme.ogg
```
