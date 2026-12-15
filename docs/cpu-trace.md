# CPUの判断と占領の経過を追う

[設計レビュー #430](https://github.com/kumakumapon/MiniStr/issues/430) の調査に使う開発用コマンド。リポジトリ直下で `npm ci` 後に実行する。標準出力は1行1件のJSON（JSON Lines）。対局画面での記録、外部送信、セーブ形式の変更はない。各軍の判断と適用後の結果を含むため、対戦中のヒントとして使わない。

## 実行例

```sh
npm run --silent cpu:trace -- --classic skirmish --seed 21653 > classic.jsonl
npm run --silent cpu:trace -- --multi strait --count 2 --difficulty hard > strait.jsonl
npm run --silent cpu:trace -- --multi marsh --count 3 --limit 100 > marsh.jsonl
npm run --silent cpu:trace -- --multi four-homelands --seed 21653 --version 26 --compare 25 > forward.jsonl
npm run --silent cpu:trace -- --multi four-homelands --seed 21653 --version 26 --compare 25 --reverse --shift 1 > reverse.jsonl
```

- 通常2軍は `--classic` に登録済みシナリオIDを指定する。既存の対戦計測と同じ modern 初期状態を使う。
- 複数軍は `--multi` に拡張戦域ID、`--count` に対応する軍数（2〜4、既定4）を指定する。統合戦術あり、海空規則2、輸送試験なし。現行配置を選び、初期設定は2軍と交差海峡が1、ほかは2。標準期限を選べる場合は標準、それ以外はマップの既定を使う。日替わりや任意のセーブを読み込む機能はない。
- `--reverse` は初期手番を反転する。`--shift N` は非対称戦域の地点に割り当てる軍をN個ずらす（0〜軍数−1）。手番を固定して地点だけを変更できる。
- `--version` は複数軍CPUの版番号（既定は新規対局用の最新版）。`--compare` を付けると同じ観測を比較版にも渡し、最初に選択が異なった時点だけ両者を記録する。その後は指定した主版だけで続行する。比較版の最終結果も必要なら版を交換して再実行する。
- 共通の既定条件は戦闘乱数種21653、普通（`--difficulty easy|normal|hard`）、均衡型。命令数の上限は `--limit` で1〜12000に設定できる。診断では候補の追加検査と出力に時間を使うため、処理性能は通常の対戦計測で比較する。再現時はコミットと引数も残す。

## 読み方

1. 先頭の `setup` で初期条件を確認する。次の `decision` は通し番号 `step`、ラウンド `round`、担当軍 `actor`、選択命令 `command` を持つ。実状態で拒否された場合は `error` と実際に適用した `applied` が付く。
2. 通常2軍の `rule` は優先順の中で実際に採用された規則。例えば `hold-relief` は守備交代、`movement` は通常移動。同じ移動命令でも理由を区別できる。`evaluation` は選択後の参考値で、異なる規則間の順位には使えない。
3. 複数軍の `top` は観測上の検査を通った上位最大3候補。空なら手番終了。`skipped` は首位確定前に検査で除外した候補数。`score` は採点結果、`factors` は処理段階ごとの増減で、距離、目標、危険、同盟支援、工場の加点などを含む。複数の効果をまとめた項目もある。固定点は命令名で表示する。`alternative` が最初に異なる命令を選んだ比較版。
4. 占領命令の `progress` には地点と残り占領値、現在の占領力、HP一定で必要な命令数 `required`、期限がある場合は今を含む残りラウンド数 `available` が入る。交戦によるHP変化や追加の手番は予測しない。
5. 各行の `ended` から開始時の `start` 番号に戻る。占領開始軍、元の所有者、部隊、地点、開始ラウンド、命令回数、残り占領値を保持する。中断時はリセット直前の値。継続命令を新しい開始に数えない。最後の `result` 行にも未完了分の終端が入る。`claims` は施設全種の終端別合計。

| 終端 | 意味 |
| --- | --- |
| completed | 占領命令で自軍所有に変化 |
| lost / left / reset | 部隊が消失／地点を離脱／その場で占領値が初期化 |
| deadline / match-end / limit | 期限判定／その他の対局終了／計測上限で未完了 |

最初の分岐と司令部の占領結果だけを抜き出す例（jq使用）。

```sh
jq -c 'select(.alternative) | {step,round,actor,selected:.top[0],other:.alternative.top[0]}' reverse.jsonl
jq -c '. as $row | .ended[]? | select(.property=="capital") | {at,army,start,end,remaining,stop:$row.step}' reverse.jsonl
```

## 四つの国土で確認した例

配置28・初期設定2・戦闘乱数種21653でv26を実行し、v25と比較した。逆順＋1地点移動では第4ラウンドの181命令目、正順＋地点変更なしでは第5ラウンドの298命令目が最初の分岐。両方で南東の工場（11,11）に歩兵生産の250点が加わり、補給指示の270点を上回った。v26はどちらも直後に補給指示を出している。

正順は第31ラウンドに自然決着。逆順は第32ラウンドの1813命令目で北東司令部の占領を始め、残り10で期限判定となった。最初の分岐と未完了の事実を切り分けて確認できる。この2戦だけでは工場の加点が期限判定の原因とは特定できない。
