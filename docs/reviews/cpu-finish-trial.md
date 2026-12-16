# 敵司令部の占領完了優先と、占領進捗を失う移動への減点

**両案とも本採用を見送る。** 前回の司令部離脱は解消したものの、自然決着は現行の10戦から完了優先で9戦、移動減点で7戦、併用で9戦に減った。特に全施設の移動に減点すると、低HP時の退避や別の目標への転進を妨げる。診断機能と再現手順を残し、通常対戦のCPUは現行を維持する。

## 自然決着と勝者

| 条件 | 自然決着 / 37戦 | 期限判定 | 期限 → 自然 | 自然 → 期限 | 命令列が変化 | 勝者が変化 | 第1 / 第2 / 第3 / 第4軍の勝数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 現行 | 10 (27.0%) | 27 | — | — | — | — | 4 / 8 / 12 / 13 |
| 完了優先 | 9 (24.3%) | 28 | 0 | 1 | 5 | 0 | 4 / 8 / 12 / 13 |
| 移動減点 | 7 (18.9%) | 30 | 2 | 5 | 26 | 14 | 7 / 11 / 9 / 10 |
| 併用 | 9 (24.3%) | 28 | 3 | 4 | 26 | 14 | 6 / 11 / 9 / 11 |

変化はすべて現行との対比較。勝数には期限判定を含む。2軍・3軍は各1条件で、各軍の参加数や配置は均等ではない。全軍の評価を同時に変えたため、勝者変更数は強さの向上を意味しない。分岐はすべて4軍「四つの国土」。残る5条件で命令差はなく、他戦域での効果は未確認。

## 占領への影響

| 条件 | 司令部の開始 / 完了 / 消失 | 全施設の開始 / 完了 / 消失 | 本人の移動による中断 | うちHP45未満 | 現行判断からの変更命令 |
| --- | --- | --- | ---: | ---: | ---: |
| 現行 | 75 / 48 / 19 | 933 / 610 / 234 | 61 | 27 | 0 |
| 完了優先 | 74 / 47 / 19 | 931 / 610 / 232 | 60 | 27 | 6 |
| 移動減点 | 62 / 39 / 16 | 870 / 583 / 244 | 12 | 1 | 63 |
| 併用 | 64 / 41 / 15 | 873 / 589 / 242 | 11 | 0 | 71 |

- 完了優先が適用された46回のうち40回はもともと同じ占領を選んでいた。命令が変わった5戦6回のうち、各戦の最初の分岐は全件が別部隊の行動（攻撃4、移動1）に先行したもの。併用の変更71回は優先11、減点60。変更命令数はその局面で元の採点なら別の命令を選んだ回数。
- 移動減点で離脱は49件減ったが、占領開始も63件減り、完了は27件減った。占領中に部隊を失った件数は10件増えた。進捗の維持だけを改善指標にすると、この影響を見落とす。
- 現行と移動減点で最初に命令が分かれた26戦では、すべて現行が占領役の離脱を選んだ。同じ開始命令の占領を追うと、減点側ではHP45未満の13件で完了5・消失8、HP45以上の13件で完了11・消失2。HP45は既存の退避判断に使われる境界。低HPの13件は現行側で同じ軍・部隊IDの後続ラウンドの命令を全件確認できた。減点側で消失した8件には後続ラウンドの本人の命令がなかった。

## 代表局面

**21803 正0。** 現行では第1軍 u58 が命令926で司令部から離脱。完了優先では924で味方 u63 の攻撃に先んじて第2軍司令部を取得した。その後、第3軍 u68 が1004で第1軍司令部を取得。第4軍司令部への着手は第32ラウンドになり、残り10で期限判定となった。現行は同じ第3軍が第4軍司令部を取得して自然決着した。移動減点単独でも u58 の移動は2,600点から1,600点に下がり、u67 の移動後、928で占領を完了した。3案とも勝者は第3軍で期限判定。局所的な離脱防止と対局の早期決着は一致しなかった。

**21637 正0。** 第4軍 u17 は港を占領中でHP9。現行では命令457で移動し、次ラウンドの582で待機した。減点側は457で別部隊を動かし、u17 は港に残り同ラウンドの515で消失した。現行の第4軍勝利から第2軍勝利に変わったが、その後の全軍の命令も変わるため、この消失だけに勝敗を帰属できない。

## 次の検証

1. 司令部の完了優先を、占領役本人が移動で離脱しようとする瞬間に限定する。別部隊の先行行動を維持し、21803 正0で取得後の第3軍の到達時期まで比較する。
2. 移動減点を再検討する場合は、回復・退避と司令部への転進を対象外にし、あと1回で完了する局面に絞る。自然決着と占領部隊の生存を併せて確認する。
3. 変更が効く別戦域と未使用の乱数種を追加する。今回の37条件だけで全戦域へ適用する判断はしない。

## 実験条件

[前回の離脱分析](cpu-claim-departure.md)と同じ37条件。基準は [48be6ca](https://github.com/kumakumapon/MiniStr/tree/48be6ca8a8a17ab432ce0e079970d194e3f0bd19)。通常難易度、balanced、複数軍 v26 の全軍に同一の評価を適用した。各条件の乱数種、手番、拠点割当をそろえ、4通りで計148対局。正・逆は手番順、0・1は拠点割当のずらし幅。ゲーム本体と過去のリプレイ再生には適用しない。

- **占領完了優先**。自軍の占領役が、存続中の敵軍が所有するその軍自身の司令部で占領を開始済み、かつ現在の占領力が残り占領値以上の場合のみ適用。全採点候補から観測上有効な該当命令の最上位を選び、軍全体の先頭にする。味方の攻撃や移動より先に実行するため、既に離脱を防げていた局面でも行動順が変わり得る。
- **移動減点**。占領開始後、本人の全移動先から (20 − 残り占領値) × 100 点を引く。HP100の歩兵の1回分の進捗10に基本占領点1,000を対応させた試験値。司令部以外の施設や低HP時の帰還も含めて副作用を調べる。同じ場所での攻撃や待機には影響しない。
- **併用**。上記2つを同時に適用する。占領優先は減点前の最高点を基準にする。各対局で候補生成、視界、同点順、戦闘処理、勝敗判定は共通。
- 自然決着は期限判定前の勝利。勝者変更は現行と勝者の軍IDが異なる対局。司令部の集計には他軍が取得した旧司令部を含め、中立は除く。対象の異なる対局全体の集計と、最初の命令差まで同じ履歴で比較できる個別局面を区別する。手番違いや同じ命令列は独立した標本ではない。

## 再現

[診断項目](../cpu-trace.md#次の1回で完了する敵司令部の占領と移動減点)を参照。依存導入後、リポジトリ直下で Bash と jq を使用する。

```bash
set -eu
out=$(mktemp -d)
run_finish_trial() {
  local map=$1 count=$2 seed=$3 shift=$4 order=$5 mode
  local args=()
  if [[ $order == reverse ]]; then args+=(--reverse); fi
  for mode in baseline priority penalty both; do
    npm run --silent cpu:trace -- --multi "$map" --count "$count" --seed "$seed" --shift "$shift" "${args[@]}" --version 26 --departures --finish-trial "$mode" > "$out/$map-$count-$seed-$shift-$order-$mode.jsonl"
  done
}
for seed in 21637 21653 21713 21739 21803 21817 21839 21851; do
  for shift in 0 1; do
    for order in forward reverse; do
      run_finish_trial four-homelands 4 "$seed" "$shift" "$order"
    done
  done
done
for seed in 21653 21803 21817; do run_finish_trial outpost-assault 4 "$seed" 0 forward; done
run_finish_trial skirmish 2 21653 0 forward
run_finish_trial canyon 3 21653 0 forward
for mode in priority penalty both; do
  pairs=()
  for file in "$out"/*-baseline.jsonl; do pairs+=("$file" "${file%-baseline.jsonl}-$mode.jsonl"); done
  npm run --silent cpu:analyze -- --pairs --episodes "${pairs[@]}" > "$out/pairs-$mode.jsonl"
  jq -s 'def totals: {natural:map(select(.result=="victory"))|length, changed:map(.changed)|add,
    starts:map(.finishTrial.starts)|add, completed:map(.finishTrial.completed)|add, lost:map(.finishTrial.lost)|add,
    left:map(.all.left)|add, allCompleted:map(.all.completed)|add, allLost:map(.all.lost)|add};
    {base:(map(.left)|totals),trial:(map(.right)|totals),diverged:map(select(.first))|length,
    winnerChanged:map(select(.left.winner!=.right.winner))|length,
    gained:map(select(.left.result=="deadline" and .right.result=="victory"))|length,
    lost:map(select(.left.result=="victory" and .right.result=="deadline"))|length}' "$out/pairs-$mode.jsonl"
done
echo "$out"
```
