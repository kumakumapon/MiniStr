# 行進 / Frontier

`frontier-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

144 BPM、ニ短調、4/4拍子、約26.67秒の16小節ループです。付点リズムの金管主題に、低いホルンの上行・下行の返しを加えました。弦の16分音符は各和音の長短に合わせて音を変えます。後半は高い金管のユニゾンを広げ、スネアロールと太鼓で冒頭に戻ります。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs frontier
ffmpeg -i frontier.wav -af volume=-3.9dB -c:a libvorbis -q:a 3 frontier-theme.ogg
```
