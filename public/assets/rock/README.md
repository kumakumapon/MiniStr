# ロックアレンジ

MiniStr の原曲の旋律をもとに、ギター、ベース、ドラムをプログラムで合成した音源です。外部の楽曲や録音サンプルは使っていません。リポジトリと同じ [MIT ライセンス](../../../LICENSE) で配布します。

手番の9曲は原曲と同じテンポ・拍子で16小節をループします。戦闘曲は3.5秒の単発再生です。いずれも Ogg Vorbis、44.1 kHz、ステレオです。

「烈火」は低いギターの刻みと重いハーフタイム、「蒼雷」は細かい刻みとツーバスから入ります。ギター、ベース、キックで同じリズム譜を読み、短く切る音と伸ばす和音を弾き分けます。「戦闘」は途中で音を切り、タムの連打から最後の和音に入ります。

ギターとベースの低中域の重なりを抑え、ギターのピッキングが聞こえるように歪みと残響を調整しています。

## 再生成

[楽譜](../../../scripts/rock-music/score.mjs)、[編曲](../../../scripts/rock-music/render.mjs)、[楽器の合成](../../../scripts/rock-music/band.mjs)を使って、出力用ディレクトリで次のコマンドを実行します。単曲の場合は、例えば `node /path/to/scripts/rock-music/render.mjs frontier` で「行進」のみを生成できます。

```sh
node /path/to/scripts/rock-music/render.mjs
ffmpeg -i frontier.wav -af volume=-5.4dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact frontier-theme.ogg
ffmpeg -i dawn.wav -af volume=-5.5dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact dawn-theme.ogg
ffmpeg -i drive.wav -af volume=-5.5dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact drive-theme.ogg
ffmpeg -i wasteland.wav -af volume=-5.0dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact wasteland-theme.ogg
ffmpeg -i mist.wav -af volume=-4.5dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact mist-theme.ogg
ffmpeg -i rock-red.wav -af volume=-5.6dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact rock-red-theme.ogg
ffmpeg -i rock-blue.wav -af volume=-5.5dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact rock-blue-theme.ogg
ffmpeg -i night-patrol.wav -af volume=-4.2dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact night-patrol-theme.ogg
ffmpeg -i wave-signal.wav -af volume=-5.7dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact wave-signal-theme.ogg
ffmpeg -i battle.wav -af volume=-6.8dB -c:a libvorbis -q:a 4 -fflags +bitexact -flags:a +bitexact battle-theme.ogg
```
