# 烈火 / Blaze

`rock-red-theme.ogg` は MiniStr 用のオリジナル合成音源です。外部の楽曲・録音サンプルは使用せず、リポジトリと同じ MIT ライセンスで配布します。

160 BPM、ニ短調基調、4/4拍子、24秒の16小節ループです。左右でアタックと調弦をずらした歪みギターに、四分音符で駆け上がるリードを重ねます。後半はパワーコードを長く響かせ、シンコペーションと弦・ホルンを加えました。4小節ごとにタムが左から右へ移動します。

残響はループの先頭に折り返し、両端を3 msずつ滑らかにしています。Ogg Vorbis、44.1 kHz ステレオで、書き出し後の統合ラウドネスは -16.9 LUFS です。

出力先ディレクトリで次のコマンドを実行します。曲ごとに乱数シードが固定され、単独でも同じ WAV を生成できます。

```sh
node /path/to/scripts/generate-music.mjs rock-red
ffmpeg -i rock-red.wav -af volume=-4.5dB -c:a libvorbis -q:a 3 rock-red-theme.ogg
```
