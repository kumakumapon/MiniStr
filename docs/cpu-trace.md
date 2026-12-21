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
- 複数軍は `--multi` に拡張戦域ID、`--count` に対応する軍数（2〜4、既定4）を指定する。統合戦術あり、海空規則2、輸送試験なし。現行配置を選び、初期設定は2軍と交差海峡が1、ほかは2。標準期限を選べる場合は標準、それ以外はマップの既定を使う。広域の `wide` はオープン設定で作る。日替わりや任意のセーブを読み込む機能はない。
- `--reverse` は初期手番を反転する。`--shift N` は非対称戦域の地点に割り当てる軍をN個ずらす（0〜軍数−1）。手番を固定して地点だけを変更できる。
- `--version` は複数軍CPUの版番号（既定は新規対局用の最新版）。`--compare` を付けると同じ観測を比較版にも渡し、最初に選択が異なった時点だけ両者を記録する。その後は指定した主版だけで続行する。比較版の最終結果も必要なら版を交換して再実行する。
- 共通の既定条件は戦闘乱数種21653、普通（`--difficulty easy|normal|hard`）、均衡型。命令数の上限は `--limit` で1〜12000に設定できる。診断では候補の追加検査と出力に時間を使うため、処理性能は通常の対戦計測で比較する。再現時はコミットと引数も残す。

期限なしで100ラウンドごとに観戦が一時停止する場合、診断は `rule: session-resume` の再開命令を記録して続ける。再開も通し番号と命令数上限に含む。集計の `resumes` は再開の回数。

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

## 複数ログの原因分析

`cpu:analyze` は保存済みの診断ログを読み、指定した順に1対局1行のJSONを返す。先頭の条件・連番・占領担当・継続回数・終端・元の合計を照合する。途中で途切れたログや二重計上はエラーになる。

```sh
npm run --silent cpu:analyze -- forward.jsonl reverse.jsonl
npm run --silent cpu:analyze -- --summary forward.jsonl reverse.jsonl
npm run --silent cpu:analyze -- --episodes reverse.jsonl > episodes.jsonl
```

- `all` は全施設、`capital` は司令部に限定した内訳。分母の `starts` は一連の占領の開始回数。完了・消失・離脱・初期化・期限・その他の対局終了・計測上限の合計と一致する。`neutralCompletions` は完了のうち開始時に所有者がいなかった件数。`firstCapitalRound` は最初の司令部占領開始ラウンドで、未着手なら省略する。
- `lostOnAttack` は消失した部隊がその命令の攻撃対象だった件数。`leftByMove` は離れた当人の移動命令で中断した件数。`lostWithCapital` は、占領側の軍が自分の司令部を占領された同じ命令で部隊を失った件数。
- `shortAtStart` は初回に必要な占領回数が残りラウンドを超えた件数。`shortAtDeadline` はそのうち期限で未完了だった件数。`shortAfterStart` は初回は間に合う見積もりで、継続時に初めて不足した件数。いずれも終端別件数と重複する。
- `--episodes` で地点・担当軍・部隊・命令番号を確認できる。`rejections` には拒否理由・適用した代替命令・視界外施設の減点有無が入る。`firstShortStep` は占領命令を出した時点で初めて手数不足と推定された命令番号。開始後にHPが下がった場合も追える。
- `--summary` は入力した対局を合算する。`deadlines` は通常2軍の decision と複数軍の deadline の合計。`deadlinesWithoutCapitalAttempt` はそのうち全軍を通じて司令部の占領命令が一度もなかった対局数。勝利条件の異なる戦域は分けて解釈する。同じファイルを複数回指定すると重複する。

### 工場加点だけを除いた比較

```sh
npm run --silent cpu:trace -- --multi four-homelands --seed 21653 --version 26 --reverse --shift 1 --without-island-bonus > control.jsonl
npm run --silent cpu:analyze -- --pairs reverse.jsonl control.jsonl
```

`--without-island-bonus` は四つの国土・4軍・v26専用。`--compare` とは併用できない。診断中だけ `island-factory` の加点を相殺し、全候補を同じ同点順・観測上の合法性検査で再評価する。その命令で対局を続ける。変わった命令の元の選択は `originalCommand`、回数は集計の `changed` に記録する。これは**比較側の盤面で採点し直した回数のうち、選択が変わった回数**。分岐後の異なる盤面を直接突き合わせた差分件数とは区別する。

`--pairs` は隣り合う2ファイルを1組として、CPU版・比較指定・加点除外以外の開始条件を照合する。`first` は最初に異なる選択命令（同じなら null）。`sameTurnCommands` はその手番の残り命令の種類・対象・引数と回数が順序を除いて同一かを示す。順番の違いだけでも結果は変わり得る。異なる版を最後まで比較する場合は、それぞれの版でログを1本ずつ作る。

[固定戦域と四つの国土の集計・再現手順](reviews/cpu-trace-analysis.md)

## 敵司令部への接近を調べる

複数軍方式の2〜4軍戦で `--approach` を指定する。[調査結果と再現条件](reviews/cpu-approach.md)も参照。分析対象は各時点で生存している敵軍の司令部。中立になった旧司令部、味方、同盟の司令部は除く。最初の占領命令で接近の記録を終了し、対局自体は続ける。

```sh
npm run --silent cpu:trace -- --multi four-homelands --seed 21637 --shift 1 --version 26 --approach > approach.jsonl
jq -c 'select(.type=="result") | .approach' approach.jsonl
jq -c 'select(.type=="decision" and (.approach.entry or .approach.deferredCapture or .approach.arrival or .approach.start)) | {step,round,actor,command,selected:.top[0],approach}' approach.jsonl
```

- 終局行の `approach.opening` は各軍の初手時点で盤上の占領可能な部隊が最寄りの敵司令部へ徒歩で着くまでの最短移動回数。毎回燃料十分、他部隊なし、現在の地形・橋を固定し、実際の移動コストで1回ごとの到達範囲を逆にたどる。徒歩経路がない場合などは null。輸送や増援を含めた最速記録ではない。
- `arrival` は占領能力のある部隊が敵司令部にいることを最初に確認した命令、`start` は最初に適用された敵司令部占領命令。いずれも対局全体の初回で、未発生なら null。軍・部隊が同じかも確認する。到着後に同じ部隊が別の行動を選ぶと、採点済みで観測上有効な占領候補を `deferredCapture` に残す。
- `actions` は移動・行動前で敵司令部外の占領可能な部隊を単独指定した適用命令の件数。移動後の行動や輸送側の一括指示は数えない。`before/after` は適用前の地形・敵司令部集合で測った最短移動回数。短縮を「前進」と呼ぶ。回数が同じでも物理的には近づくことがある。`losses` は盤上・搭載中を含む全軍の占領可能部隊の消失数で、原因の判定には適用命令を照合する。
- `advanced` は前進、`interrupted` は前進する移動先を選んだが短縮できず、`disconnected` は出発地点から徒歩経路なし。`restricted` は観測上の前進先がゼロ。敵の支配領域による停止だけを無効にして前進できれば `zoc`、さらに他部隊を除いて前進できれば `occupancy`、それでも進めなければ `movement-budget`。複合要因はこの順で分類する。
- 前進可能でも有効な前進候補が順位表にない場合は `unranked`。候補があり別の行動を選ぶと `outscored`（同点を含む）。`alternative` に同じ部隊で最上位の有効な前進候補を残す。残り1回なら選択前の実盤面にその候補と占領を順に試し、`entry` に移動拒否・途中停止・占領不可・占領開始可（`rejected/stopped/cannot-start/can-start`）を記録する。試行結果はCPUの判断・本対局に戻さない。

## 敵司令部上の攻撃と占領を比較する

複数軍方式の2〜4軍戦では、`--capital-trial baseline` で通常のCPU判断、`--capital-trial priority` で敵司令部上の攻撃より占領を優先した判断を再生できる。診断専用で、どちらも `--approach` を含む。`--compare`、`--without-island-bonus` とは併用しない。[比較結果](reviews/cpu-capital-trial.md)に一括再現手順を記載した。

```bash
for mode in baseline priority; do
  npm run --silent cpu:trace -- --multi four-homelands --seed 21637 --shift 1 --version 26 --capital-trial "$mode" > "$mode.jsonl"
done
npm run --silent cpu:analyze -- --pairs baseline.jsonl priority.jsonl
jq -c 'select(.competingCapture) | {step,round,actor,command,originalCommand,competingCapture,top}' priority.jsonl
```

1. 通常CPUが選んだ攻撃の実行部隊が生存中の敵軍が保持するその軍の司令部にいて、同じ部隊の占領候補が観測上有効なら、全順位からその候補を取得する。中立化した旧司令部、自軍・同盟の司令部、別部隊の攻撃は対象外。
2. `competingCapture` は両条件で記録する。優先側だけ、選んだ攻撃を `originalCommand` に保存し、占領を `command` として適用する。`top` は元の採点順を保つ。移動や生産の採点は変更しない。初回の占領開始後も終局まで同じ条件を適用する。
3. `cpu:analyze --pairs` には「現行、優先」の順でファイルを渡す。開始条件、CPU版、初回の競合と分岐位置を照合する。`capitalTrial.first` は両条件で同じ局面になる最初の競合。`survival` はこの部隊が次の自軍手番を迎えた時点の生存（alive）、それまでの消失（lost）、生存したまま先に終局・計測終了（censored）を表す。競合のない対局では両項目を省略する。
4. `capitalTrial.opportunities` は対局全体の競合命令数。分岐後は盤面が変わるため、両条件の2回目以降を一対一には比較しない。`capitalTrial.starts/completed/lost/firstRound` は所有者のある司令部に絞った占領開始件数、完了件数、占領中の部隊消失件数、初着手ラウンド。通常の `capital` 集計は中立地点も含む。占領の継続は同じ1件にまとめる。

## 敵司令部の占領部隊に対する味方の支援

複数軍方式の診断に `--support` を付けると、敵軍が所有する司令部マスの占領開始から終了まで、占領部隊への攻撃命令に `support` が付く。所有軍の本来の司令部と異なる旧司令部には `support.claim.former` が付く。中立マスは除く。占領中に自軍司令部を失う場合などは `cpu:analyze --episodes` の `lostWithCapital` も参照。[分析結果と分岐の再現](reviews/cpu-support.md)に検証条件をまとめた。

```bash
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21653 --shift 1 --reverse --support > support.jsonl
jq -c 'select(.support) | {step,round,support}' support.jsonl
npm run --silent cpu:analyze -- --episodes support.jsonl | jq '.episodes[] | select(.property=="capital" and .end=="lost")'
```

- 攻撃した部隊のIDを事後に照合し、直前の占領側の自軍手番で見えていたかを各判断時点の観測から調べる。`turnStart/turnEnd` はその手番の命令範囲。`lastSeen` はその中で最後に観測した位置、`position` は実際に攻撃した位置。`before/after` は占領部隊のHP。`hits` は集計時に開始命令番号、部隊、地点、適用命令を照合した記録。
- 支援の対象は、占領部隊を除く同一軍の部隊が、その相手を直接または移動後に攻撃する機会。各判断時点の視界内で全到達先を試す。CPUの採点対象外の移動も含む。別軍の同盟相手、補給、進路封鎖、別の相手への攻撃、複数部隊の行動順の組み替えは含まない。
- `supported` は実際に味方がその相手を攻撃。`available` は占領部隊が現地にいる間に機会があったが未実行。`before-arrival` は現地にいる前だけ機会あり。`no-option` は相手を観測しても機会なし。`unseen` は手番を通して未観測。先に該当する分類を採用する。敵の生産・移動はその後にも起こり得る。
- `reachGap` は、相手を観測した各時点で行動可能な他の自軍部隊について、相手までのマンハッタン距離からゲーム内の移動と射程の上限を引いた最小値。正なら地形・交通・燃料・弾薬・相性を無視しても届かない。ゼロ以下でも実行可能とは限らない。計算対象がなければ省略する。
- `choices` は各支援部隊の代表例。占領部隊が現地にいる時点を優先し、予測ダメージ最大、同値なら先に見つかった候補を記録。`option.score` は最初の命令の点数で、順位表にない場合は省略。`selected` は同時点の実際の適用命令で、別部隊の場合がある。`probe` は実盤面を分岐して試した相手の残りHP、または途中停止・命令拒否。実盤面の情報をCPUに返さない。
- `--support-move 命令番号,部隊ID,x,y` を併用すると、指定した1件だけ同じ部隊の通常移動または司令部以外の占領を、観測上有効で採点済みの別の移動に差し替える。以降はCPUが判断する。`top` は元の順位、`originalCommand` は元の命令。`--capital-trial` など他の比較とは併用しない。

### 占領部隊を支援する移動の比較

`--support-bonus` は複数軍エンジンの v26 専用。0～2200 の整数で、他の比較指定とは併用しない。支援と到達の記録を自動で有効化する。[比較結果と全条件](reviews/cpu-support-bonus.md)も参照。

```bash
for bonus in 0 1100 2200; do
  npm run --silent cpu:trace -- --multi four-homelands --count 4 --seed 21637 --shift 1 --version 26 --support-bonus "$bonus" > "support-$bonus.jsonl"
done
npm run --silent cpu:analyze -- --pairs --episodes support-0.jsonl support-1100.jsonl support-0.jsonl support-2200.jsonl
```

- 現在の視界で敵司令部にいる自軍の占領可能部隊を狙える敵に、味方が移動することで初めて有効な攻撃ができるなら、その移動に一度だけ加点する。0点では通常の命令を採用する。
- 選択した支援移動の `supportTargets` は占領部隊と敵のIDの組。加点は `top[].factors` の `capture-support`、選択が変わった場合の同じ盤面での元の命令は `originalCommand` に残る。移動後の攻撃は強制しない。
- `--pairs` は同条件の0点、正の点数の順に指定する。最初の分岐と元の命令を照合する。`supportTrial.moves` は適用された支援移動数、`followUps` は同じ手番にその部隊が対象の敵を攻撃した件数。いずれも自発的な支援を含む。`changed` は加点で選択が変わった命令数。`supportTrial.starts/completed/lost/firstRound` は中立を除く司令部マスの占領開始数、完了数、部隊消失数、初回開始ラウンド。

### 占領役自身の移動による中断

複数軍 v26 の `--departures` で、占領開始後に本人の移動で離脱したときだけ `departure` を記録する。`--support-bonus` との併用も可能。[分析結果](reviews/cpu-claim-departure.md)を参照。

```bash
npm run --silent cpu:trace -- --multi four-homelands --count 4 --version 26 --seed 21803 --departures > leave.jsonl
npm run --silent cpu:analyze -- --episodes leave.jsonl | jq '.episodes[] | select(.departure) | {start,stop,property,departure}'
```

- `progress.before/power/required` は離脱直前の残り占領値、現在の占領力、同じHPで必要な占領回数。`afterMove` は実際の移動後の元のマスの占領値。
- `move` は選んだ移動、`capture` は同じ部隊の占領候補。占領が上位3件にない場合も、全採点候補での順位（観測による除外前、1始まり）、得点、内訳を残す。候補がないときは省略する。
- `probe` は移動直前の実盤面で占領を1回だけ試した結果。取得できたときは `completed=true`、残り0。拒否された場合は `error` に理由を残す。試行後の盤面は破棄する。
- `withoutStrike` は本人の全移動候補から `strike-opportunity` による増分だけを除き、同点順と視界の判定を保って再評価した結果。`unit` は本人の最上位、`army` は自軍全体の次の命令。他の部隊が先に動くと、その後の選択は変わり得る。診断は元の対局の命令を変更しない。

### 次の1回で完了する敵司令部の占領と移動減点

複数軍 v26 の `--finish-trial` は、現行の `baseline`、占領完了優先の `priority`、占領進捗を失う移動の減点 `penalty`、併用の `both` を選択する。ほかの比較指定とは併用できない。`--departures` を付けると離脱の内訳も調べられる。[実験条件と結果](reviews/cpu-finish-trial.md)を参照。

```bash
for mode in baseline priority penalty both; do
  npm run --silent cpu:trace -- --multi four-homelands --count 4 --version 26 --seed 21803 --finish-trial "$mode" --departures > "$mode.jsonl"
done
npm run --silent cpu:analyze -- --pairs --episodes baseline.jsonl priority.jsonl baseline.jsonl penalty.jsonl baseline.jsonl both.jsonl
```

- `finish-capital` は観測上有効で、敵の現役司令部の占領を今のHPで完了できる候補を元の最高点より1点上にする。元々1位のときも記録する。`lost-progress` は占領途中の部隊が移動すると失う進捗1点につき100点を引く。全施設に適用し、攻撃や待機は減点しない。
- `top` は再評価後の上位候補。命令が変わった場合は `originalCommand` が同じ局面の現行判断、`originalFactors` がその候補の再評価後の内訳。現行の点数を復元するには実験の増減分を除いて合計する。
- `--pairs` は同じ条件の baseline、変更側の順。最初の分岐と元の命令を照合する。`finishTrial.promoted` は完了優先を適用した回数、`promotionChanges` はそのうち選択が変わった回数、`penaltyChanges` はそれ以外の減点による変更回数。併用時に両方が作用した場合は完了優先に数える。`starts/completed/lost` は中立を除く司令部マスの占領開始・完了・部隊消失。

### 期限判定を最後の脱落後の進み具合で分類する

複数軍の期限あり対局に `--deadline-review` を付ける。[27対局の分析と再現手順](reviews/cpu-deadline.md)も参照。

```bash
npm run --silent cpu:trace -- --multi four-homelands --seed 21713 --shift 1 --version 26 --deadline-review > review.jsonl
npm run --silent cpu:analyze -- review.jsonl | jq '.deadlineReview'
npm run --silent cpu:analyze -- --summary review.jsonl | jq '.deadlineCategories'
```

- `deadlineReview.phases` は残存軍の構成が同じ期間。脱落を生じた命令をその期間の最後とし、次の命令で新しい期間を始める。`start` と `round` は開始命令番号とラウンド。`armies` は開始時の軍、`eliminated` はこの期間に脱落した軍。`alive` は終局時の残存軍。
- `arrival` は占領可能部隊が現役の敵司令部にいた最初の観測。期間開始前に到着済みの場合も含む。`claims` はその期間に終了した現役の敵司令部での占領。占領開始が前の期間でも、終了時の期間に1回だけ記録する。中立・他軍が取得済みの旧司令部は除外する。
- `closest.turns` は行動可能な自軍占領役の手番で調べた、現在地から最も近い敵司令部までの最小徒歩移動回数。司令部上の部隊を除き、他部隊なし、燃料満タンで地形と橋を考慮する。`entry` は到達を記録する前に観測上選べた移動について、当時の盤面を分岐して実際に移動・占領開始ができた最初の例。後続の対局には反映しない。
- `actions` は未移動・未行動で徒歩経路がある占領役本人の命令を集計する。`advanced` は徒歩回数が減った、`other` は減らせる移動先が見えていたが減らなかった、`zoc` は支配領域の制約を外すと前進できた、`occupancy` はさらに他部隊を除くと前進できた、`movement-budget` はそれでも前進できなかった場合。最短回数が同じマスへの移動も非前進に含む。
- `blockers` は `occupancy` を再検査した結果。支配領域を無効にした同じ観測盤面で、他の味方だけを除くと前進可能なら `friendly`、敵だけなら `enemy`、どちらか片方でよければ `either`、両方が必要なら `both`。`firstBlock` は最初の該当命令。`losses` は盤面から消えた占領可能部隊数で、軍の脱落による消失も含む。
- `category` は期限判定対局について最終期間で分類する。自然決着は `victory`、命令上限で中断した対局は `limit` として期限判定の集計から除く。`--summary` の `deadlineCategories` は診断付きの期限判定のみを集計する。

### 占領役の先行移動と進路確保

複数軍 v26 で `--traffic-trial` に現行の `baseline`、先行移動の `first`、進路確保の `clear`、両者を併用する `both`、または以下の終盤限定の条件を指定する。期限判定の診断を自動で併用する。ほかの比較条件や `--departures`、`--support`、`--approach` とは組み合わせない。[実験条件・結果・集計方法](reviews/cpu-traffic.md)も参照。

```bash
for mode in baseline first clear both; do
  npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21803 --reverse --traffic-trial "$mode" > "$mode.jsonl"
done
npm run --silent cpu:analyze -- --pairs --episodes baseline.jsonl first.jsonl baseline.jsonl clear.jsonl baseline.jsonl both.jsonl
```

3・4軍戦で生存軍が2軍になった時点から、未移動・未行動の自軍占領役が、敵司令部までの最短徒歩回数を減らせる移動先を数える。占領能力のない部隊の移動を観測盤面上で仮適用し、移動前後の差で評価する。[終盤の比較結果](reviews/cpu-final-lanes.md)も参照。

- `late-clear` は前進先が減れば115点減点。全期間の `clear` と同じ評価。
- `late-last` は前進先が1つ以上からゼロになった場合だけ115点減点。
- `late-open` はゼロから1つ以上に戻った場合だけ115点加点。移動元を空けても移動先が進路を塞ぎ続ける場合は加点しない。
- `late-both` は `late-last` と `late-open` の併用。加点・減点は各1回までで、別の占領役の最後の前進先を奪うと相殺される。先行移動は使わない。

#### 記録の読み方

- `top` は通常評価。命令が変更された場合、`originalCommand` が元の命令、`traffic.rank` が採用した候補の元の順位。`traffic.block` は元の移動で前進先が減る占領役の一例と移動前後の選択肢数。`traffic.opened` は採用候補で前進先が復活する占領役の一例と選択肢数。`traffic.first` は先行移動への差し替えを示す。
- `--pairs` は同じ初期条件の現行と変更側をこの順に指定する。最初の命令差を照合し、`trafficTrial.firstMoves/openedMoves/clearMoves` に先行移動、開通を伴う変更、それ以外の進路確保による変更回数を記録する。`all/capturers` は全部隊と占領可能部隊のラウンド間生存数（survived）と対象延べ数（exposed）。`starts/completed/lost` は中立を除く司令部マスでの占領開始・完了・部隊消失数。
- `deadlineReview.phases[].entry` に最初に確認した進入機会の通常採点候補 `candidate` と全候補中の `rank` を追加する。採点されていないときは順位0。
- 別実験の `--entry-at 命令番号` は、指定した攻撃・占領を同じ部隊による現役の敵司令部への移動に置き換え、直後の1命令で占領を開始する。その後は通常CPUに任せる。観測上有効な採点済み候補を選び、実盤面で移動と占領開始を検証する。失敗時や指定命令まで到達しない場合はエラーで終了する。

### 敵司令部の攻略見込みと担当候補

`--operations` は期限のある複数軍 v26 の診断専用。自動で `--deadline-review` を併用する。通常の命令を変える比較オプションや他の個別診断とは併用しない。[69条件の検証結果](reviews/cpu-operations.md)も参照。

```bash
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21943 --shift 2 --deadline-review > base.jsonl
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21943 --shift 2 --operations > operations.jsonl
npm run --silent cpu:analyze -- --pairs base.jsonl operations.jsonl
npm run --silent cpu:analyze -- --summary operations.jsonl
```

- `decision.operation` は各判断の直前に自軍の観測から推定した攻略候補。実際に選んだ命令と通常の採点は従来の `command`、`top` を読む。セッション再開には付かない。CPUが内部に保持していた作戦を示すものではない。
- `plan.target/unitId` は敵司令部の所有軍と占領担当候補。生存中の敵が保持する司令部と展開済み自軍占領役の組を調べ、期限に間に合う、占領進捗がある、完了が早い、徒歩回数が少ない順に優先。同順位は通常の自陣基準の順序を使う。間に合わなくても比較用に候補を残す。
- `turns` は他部隊を除き燃料満タンで地形から求めた最短徒歩回数。`points` は残り占領値。視界外は `assumed: true` で初期値20とし、担当が入れ替わる場合も20に戻す。`required` は現在HPでの必要占領回数。移動直後に着手可能なら同じラウンドとして数える。
- `plan.earliest` は地形と現在HPに基づく楽観的な完了ラウンド。`operation.earliest` は全組での最小値。`forward` は現在の燃料・観測上の占有と支配領域のもとで徒歩回数が減る移動先。`arrival/finish` は現在の移動・行動を消費済み（spent）、または今すぐ前進できないときに必要な1手分を見込んだ到達・完了ラウンド。次回以降の閉塞継続、補給、輸送、他部隊の移動、増援は予測しない。`delay` の閉塞理由は期限診断の分類に従う。
- `reason` は見込みあり（feasible）、現在の遅れで期限超過（delay）、楽観値でも期限超過（too-late）、対象なし（no-target）、占領役なし（no-capturer）、搭載中などで徒歩経路不明（unknown-route）。期限当日の完了は見込みあり。徒歩経路不明や一時的な期限不足だけでは実際の攻略不能を意味しない。
- `plan.attack` は今すぐ占領を始めても継続が必要な場合に、観測中の敵が現在位置から撃てる最大の一撃を仮定した感度分析。最初の占領後に被弾した場合の完了見込みを記録し、撃破なら `finish: null`。敵の移動や集中攻撃は含めない。予測に実際の被弾結果を使わない。
- `operation.start` から `result.operations.episodes` の同一軍・目標・担当の区間を引く。変更直前で旧区間を閉じ、目標変更、担当変更、担当消失、対象消滅、軍脱落、完了、候補なし、終局を区別。完了は担当候補本人が対象司令部を占領した場合だけ。`action` は担当本人の適用命令を前進、他の移動、対象の占領、他施設の占領などに分類する。
- `result.operations.openings` は前進先ゼロの未行動担当について、自軍の別部隊の移動直後に初めて選択肢が生じた事例。同一手番で開いたマスへの本人の移動（used）、他部隊の移動（other）、前進先消失の観測（reblocked）、別行動や手番終了（unused）などを追う。観測の変化を含むため、移動との因果や援護の意図は断定しない。
- `cpu:analyze` の対局別 `operations.firstOutlook/firstRisk` は最終期間の各軍の最初の判断と、初めて見込みあり以外になった判断。`--summary` は診断付き対局のみを `operations` に集計する。`reasons/threatened` は判断回数、`ends` は区間の終端、`lanes` は開通事例の終端。`targetReturns/moveReturns` は同じ軍の推定目標、同じ部隊の移動命令の目的地が連続重複を除いて A→B→A と戻る回数。実際の経路や意図とは区別する。

`firstRisk.previousStep` は同じ軍の直前の判断。最終期間に入ってすぐ見込みがなければ `transition: initial`、ラウンドをまたげば `next-turn`、同一手番なら直前の担当の行動分類または `other-command`。同じ軍で後から見込みが戻った最初の命令を `recoveredAt` として記録する。回復時に目標や担当が変わっている場合も含む。

### 次の自軍手番で攻略見込みを失った原因

`--operation-loss` は `--operations` を自動で有効にし、担当や目標を維持した場合の見込みと、手番の間に起きた変化を記録する。対象・併用制限は作戦診断と同じ。[37軍の結果と各命令番号](reviews/cpu-operation-loss.md)も参照。

```bash
npm run --silent cpu:trace -- --multi four-homelands --count 4 --version 26 --seed 21637 --shift 1 --operations > before.jsonl
npm run --silent cpu:trace -- --multi four-homelands --count 4 --version 26 --seed 21637 --shift 1 --operation-loss > loss.jsonl
npm run --silent cpu:analyze -- --pairs before.jsonl loss.jsonl
npm run --silent cpu:analyze -- --summary loss.jsonl
```

- `decision.operationLoss` は同じ軍の直前の候補から目標または担当が変わったときと、各期間で初めて見込みが消えた判断が手番をまたいだときに出る。軍の脱落で期間を区切る。記録と試算は通常命令の適用後だけに行い、次の判断には使わない。
- `cpu:analyze` の `operationLoss.cases` は、最終期間の分類が out-of-range / blocked-entry / unused-entry で、かつ最初の見込み消失が next-turn の軍を1件ずつ抽出する。`previousStep` と `step` は前後の命令、`hitSteps` は旧担当のHPが減った直接攻撃の命令、`recoveredAt` は後から軍の見込みが戻った命令。目標や担当は戻る前と異なる場合がある。
- `detail.before` は直前の候補、`previous` は同じ組を次の判断時点で再計算した結果、`chosen` は次の候補。`keepTarget` は目標だけ、`keepUnit` は担当だけを固定した最良候補。`slack` は当初の余裕、`clockOnly` は経過ラウンドから前回の見積もりに含まれた1手の遅れを差し引いた完了ラウンド。`extraRounds` は次の候補が期限を何ラウンド超えるかを表す。候補なしは省略する。
- `alternatives` は旧目標・担当を固定し、条件を変えたとき期限に間に合うかを示す。手番終了時の観測で担当の行動権を戻す ready、次の観測で担当の損害を戻す restoreUnit、次の観測にいる移動済みの敵を移動前に戻す undoMoves、後二者を併用する restoreBoth。試算できない場合は null。詳しい完了予測とHPは `detail` を参照。
- `--summary` の `operationLoss.outcomes` は見込み消失時、`phaseChanges` は抽出した軍の最終期間全体、`changes` は全対局の全期間での候補間の変更を数える。後二者は候補なしへの遷移と脱落による期間の境界を除く。`probes` は比較ごとに yes / no / unknown を分ける。

### 手番終了時の進路と被弾の予測

`--operation-forecast` は `--operation-loss` を自動で併用する。期限のある複数軍 v26 の診断で、命令や候補の順位は変えない。[比較実験の結果](reviews/cpu-operation-forecast.md)も参照。

```bash
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21637 --reverse --operation-loss > loss.jsonl
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21637 --reverse --operation-forecast > forecast.jsonl
npm run --silent cpu:analyze -- --pairs loss.jsonl forecast.jsonl
npm run --silent cpu:analyze -- --summary forecast.jsonl
```

- 最終ラウンドより前の手番終了で、推定担当が行動済み、または移動を使い切り今後も移動が必要な場合（delay が spent）、`decision.operationForecast.prediction` に旧目標・担当を固定した完了ラウンドを記録する。視界外の敵や未来の実行結果は入力しない。
- `finish.baseline` は従来の見込み。`route` は今の観測配置と燃料を維持し、ラウンドを1つ進め担当の行動権を戻して前進先を再計算する。移動と占領着手の重複は数えない。司令部に未到達で前進先がなければ従来値にさらに1手を加える。`forward` と `delay` はこの推定局面の前進先と制約。
- `stationary` は見えている敵がその場から与えうる最大の一撃、`damage` は移動後の攻撃も含む最大の一撃を従来値に反映する。`combined` は進路と移動込みの一撃、`focus` は進路と最大二撃を併用する。二撃は攻撃元の部隊と射撃位置が両方異なる組に限定する。`shots` に攻撃候補と予測損害を記録する。HP低下後の占領力で残りの必要回数を再計算し、予測損害がHP以上なら完了ラウンドは null。
- `operationForecast.check` は次の自軍判断から元の命令番号を参照する。新しい担当が選ばれた場合も同じ担当と敵司令部の組を再評価する。次の判断がない場合は unfinished、手番を飛ばした場合は skipped、目標消滅は target-gone、徒歩経路不明は unknown。旧担当の消失は lost とし、目標消滅を優先する。
- `cpu:analyze` の `operationForecast` は上記の比較不能と従来値で期限超過の alreadyLate を除いた checked 件を集計する。失敗（failed）は旧担当消失または次手番の再評価で期限超過。各予測の期限超過または撃破を警告として、検出 detected、誤警告 falseAlarm、見逃し missed、正しく警告なし clear に分ける。lethal と falseLethal は撃破予測のうち消失した件数と生存した件数。priorDetected は前回の未到達・手番またぎの該当例 prior に対する検出数。
- exposed は移動込みの一撃が可能、reduced は次手番でHPが純減または担当消失、exposedReduced はその両方を満たす件数。途中の修理や合流もあり、HP差だけで攻撃の有無は決められない。

## 案Aの命令選択を比較する

期限のある複数軍 v26 が対象。基準は診断のみの `--operations`。実験側では代わりに `--operation-trial plan` または `--operation-trial route` を指定する。他の試験や損失・被弾予測診断とは併用できない。全軍に同じ方式を適用する。

```bash
npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21943 --shift 2 --operations > base.jsonl
for mode in plan route; do
  npm run --silent cpu:trace -- --multi four-homelands --version 26 --seed 21943 --shift 2 --operation-trial "$mode" > "$mode.jsonl"
  npm run --silent cpu:analyze -- --pairs --episodes base.jsonl "$mode.jsonl"
done
```

- `plan` は毎回の観測から目標・担当・完了予定を計算する。期限内に間に合う担当の移動・待機に限り、候補順位の順に目標までの徒歩手数を減らす移動、目標上なら占領を選ぶ。自軍司令部に観測済みの敵占領役がいる場合や該当候補がない場合は通常判断を維持する。
- `route` は行動済み部隊の次手番も見積もる。現在の占有と残燃料で次回も前進先がないときは `operation.plan.nextBlocked` を立て、到着と完了をさらに1手遅らせる。移動先の比較でも、目標に着かない移動を観測盤面で仮実行し、同じ担当が次回前進できない候補を飛ばす。全候補を飛ばした場合も通常判断に戻す。
- 命令変更時は `originalCommand` が通常命令、`top` が通常の上位候補、`command` が採用命令。`operationChoice.rank` は観測検査前の全候補での順位、`blocked` は変更先までに次手番の見込みで飛ばした候補数。分析時は基準を左に置く。最初の変更が命令列の分岐と一致することを検査する。対局別の `operationTrial` で最初の変更と敵司令部の占領実績を確認できる。

[案Aの比較結果](reviews/cpu-operation-trial.md)

## 占領中の消失と開始地点別の敗因を再生する

`cpu:analyze --outcomes` は作戦診断の命令列を初期状態から再実行し、拒否命令と代替命令、勝者、終局区分を照合する。対象は案Aの69条件で使用する four-homelands、outpost-assault、canyon、skirmish の現行レイアウト。完走ログを使う。`--pairs` や `--episodes` と併用できる。

- `outcomes.events` は中立を除く敵司令部の占領区間。着手時の HP、視認できた敵の最大1発・最大2発の予測ダメージ（single、pair）、実際の被弾履歴（hits）と終端（cause）を返す。seen は攻撃した部隊が着手時に視認できたかを示す。命令番号は1始まり。attack は敵の攻撃、counter は自分から攻撃した際の反撃、eliminated は致死攻撃を伴わない軍の脱落。
- `outcomes.scores` は終局時の生存軍の期限判定用得点。四つの国土の4軍戦では `outcomes.site4` に配置ずらし後の地点4の軍と、勝利、引き分け、司令部陥落、その他脱落、施設差または同数時のHP差を記録する。勝者との得点差は期限負けの場合だけ解釈する。
- `--operation-scope` は四つの国土4軍戦の `--operation-trial route` 専用。site4 は開始地点4だけ、others は他の3軍だけに命令変更を適用する。skip-site4-r2 は第2ラウンドの地点4だけ命令変更を止める。対象外の軍でも診断用計画を算出する。対象軍は軍番号や手番順によらず設定の siteArmies[3] で決める。

```bash
args=(--multi four-homelands --count 4 --version 26 --seed 21637 --shift 0)
npm run --silent cpu:trace -- "${args[@]}" --operations > base.jsonl
npm run --silent cpu:trace -- "${args[@]}" --operation-trial route > route.jsonl
npm run --silent cpu:analyze -- --pairs --outcomes base.jsonl route.jsonl
for scope in site4 others skip-site4-r2; do
  npm run --silent cpu:trace -- "${args[@]}" --operation-trial route --operation-scope "$scope" > "$scope.jsonl"
  npm run --silent cpu:analyze -- --pairs --episodes base.jsonl "$scope.jsonl"
done
```

[案Aの占領担当消失と開始地点4の敗因分析](reviews/cpu-operation-outcomes.md)

## 占領役への反復攻撃と工場確保の分担

`--interception` は `--outcomes` を含む。敵司令部の占領中に複数回被弾し敵の攻撃で消失した区間を対象に、実際の攻撃元を味方が先に撃破できたかを再生盤面で調べる。反撃の有無は `hits[].counter` で確認する。repeated は反撃を含む同一部隊からの再被弾、repeatAttack は反撃を除く同一部隊からの再攻撃。reason は機会なし、視界外、候補なし、実盤面で不成立、損害のみ、撃破の区分。攻撃した部隊のIDは診断にのみ使用する。

- `outcomes.events[].windows` は hits と同じ順。初弾は着手後、同じ敵からの再被弾は直前の同じ敵からの被弾後から、対象命令直前までを調べる。初弾には着手した手番の着手前の調査結果も preparation に記録する。
- frames は検討できた自軍命令数、seen はそのうち敵が見えていた回数、options は延べ初撃候補数、actual は別の味方が実際にその敵を攻撃した命令番号。best は試した分岐で攻撃元の残HPが最小のもの。同じ残HPなら少ない部隊数を優先する。
- 各時点の観測から占領役を除く自軍の攻撃と移動後攻撃を列挙し、実際の盤面で移動・攻撃の成否を確認する。1部隊目の攻撃後に再観測して、別の1部隊まで追加で攻撃する。残HPゼロはその分岐での撃破。別の敵の行動や、その後の占領完了までは予測しない。

`--factory-trial` は `--operation-trial route` と併用し、全軍に同一の分担規則を適用する。通常評価の移動先が中立または敵の工場で、案Aがその部隊を工場以外へ移動させる場合、通常の移動を維持する。以下の4方式を案Aと比較する。

| 指定 | 追加の分担 |
| --- | --- |
| keep | 工場への移動を維持する |
| split | 同じ手番の後続の占領役に同じ敵司令部への前進を割り当てる |
| relay | split の引き継ぎ期限を次の自軍手番終了まで延ばす |
| reserve | 先に動く別の占領役に攻略を割り当てる。元の担当の最上位合法候補が工場行きで、案Aで変更されると予測できた場合に1手番1回まで実行する |

split と relay は軍ごとに最新の未処理の競合だけを保持する。工場に向かう部隊は代役に使わず、既存の移動・待機の機会に同じ目標へ期限内に前進できるかを再判定する。代役による移動後の占領継続は固定しない。reserve の予測後も盤面が変われば工場へ向かわない場合がある。

```bash
args=(--multi four-homelands --count 4 --version 26 --seed 21911 --shift 2 --operation-trial route)
npm run --silent cpu:trace -- "${args[@]}" > route.jsonl
npm run --silent cpu:analyze -- --interception route.jsonl
for mode in keep split relay reserve; do
  npm run --silent cpu:trace -- "${args[@]}" --factory-trial "$mode" > "$mode.jsonl"
  npm run --silent cpu:analyze -- --pairs --episodes route.jsonl "$mode.jsonl"
done
npm run --silent cpu:analyze -- --outcomes keep.jsonl
```

`factoryTrial.conflictSteps` が工場への移動を残した命令番号。backups は別部隊の前進命令、redirects はそのうち通常の命令が変わった件数。reserve では事前の割り当て自体が通常命令を変える。`outcomes.factoryStaff` は競合時点の他の占領役数、配置済み数、未移動・未行動の配置済み部隊IDを返す。ready には燃料不足や経路閉塞の部隊も含む。

[反復攻撃と工場確保の実験結果](reviews/cpu-escort-factory.md)

## 手番開始時の護衛と担当分担

`--planning` は `--outcomes` を含む事後診断。前節の案Aと keep のログを使う。命令前の状態を対局ごとに保持し、護衛の配置ごとに介在する命令を再生するため、通常の集計より時間がかかる。

```bash
args=(--multi four-homelands --count 4 --version 26 --seed 21637 --shift 0 --operation-trial route)
npm run --silent cpu:trace -- "${args[@]}" > route.jsonl
npm run --silent cpu:trace -- "${args[@]}" --factory-trial keep > keep.jsonl
npm run --silent cpu:analyze -- --planning route.jsonl keep.jsonl
```

- `outcomes.events[].escorts` は敵司令部の占領中に攻撃で撃破された区間で、同一砲兵が能動攻撃を複数回命中させた場合の初弾ごとの記録。距離から主砲（2〜3）と隣接攻撃を分け、初弾まで連続してその距離帯にいた区間への進入命令を entry、進入主体を by とする。自軍が進入した場合は進入手番の一つ前、敵の移動等ならその直前の自軍手番の開始命令が start。開幕から射程内、直前手番なし等では start を出さない。
- visible は配置時点での砲兵の視認、present は占領役の存在。次の自軍手番が初弾より前にある場合の開始命令が next。baseline は実際の next の盤面で占領役以外がその砲兵を攻撃できたかを示す。placed は護衛1部隊の移動または現位置待機が成立した延べ数、replayed は護衛本人の元の命令を省き、他の命令を next まで実行できて両部隊が残った数。護衛の配置先に届かない分岐や、他部隊の移動が元の到達地点から変わる分岐は除く。seen は next で砲兵を視認できた配置数、armed はそのうち護衛が攻撃できた配置数。
- best / stay / relocated はそれぞれ全配置、現位置待機、移動配置で next に護衛自身が攻撃できた例のうち、攻撃後の砲兵の残HPが最小のもの。占領役が進入したケースでは、護衛の攻撃後も記録上の進入命令まで再生可能なことを要求する。baseline にはこの追加条件を課さない。視界外の砲兵を目標に選べたとは解釈しない。
- `outcomes.factoryStaff[].allocation` は競合が起きた手番の最初の観測に戻し、その工場と攻略予定の敵司令部に異なる部隊を割り当てる。available は未移動・未行動の配置済み占領役、starters は先に工場へ着手し期限内に完了できる見込みの部隊。pairs は工場担当 worker、攻略担当 advance、工場を先に動かすか factoryFirst の組ごとに成立した最初の一例。攻略担当は徒歩手数を減らすか司令部上で占領可能であること。移動後も次手番の前進先があり、現在のHPと地形から両方の占領完了見込みが期限内になることを求める。後続手番の被弾や敵の移動は予測しない。

[手番開始時の分析結果](reviews/cpu-turn-planning.md)

## 手番開始時に担当を決める比較実験

`--operation-trial route --factory-trial keep` を基準に、`--opening-trial protect` と `--opening-trial push` をそれぞれ比較する。複数軍 v26 の診断専用。全軍に同じ条件を使い、直前の実験で判明した競合の命令番号や将来の敵位置は参照しない。

```bash
args=(--multi four-homelands --count 4 --version 26 --seed 21637 --shift 0 --operation-trial route --factory-trial keep)
npm run --silent cpu:trace -- "${args[@]}" > keep.jsonl
for mode in protect push; do
  npm run --silent cpu:trace -- "${args[@]}" --opening-trial "$mode" > "$mode.jsonl"
  npm run --silent cpu:analyze -- --pairs keep.jsonl "$mode.jsonl"
done
npm run --silent cpu:analyze -- --outcomes --episodes keep.jsonl protect.jsonl push.jsonl
```

1. 自軍手番最初の観測で、既存の攻略計画が期限内かつ前進可能な場合に、担当を司令部へ継続させる。自軍司令部に敵の占領役がいれば分担しない。今いるマスで占領できる部隊も分担から外す。
2. 攻略役からマンハッタン距離で移動力以内にある中立・敵工場を競合候補とする。通常CPUの候補順位順に別の占領役の工場行きと攻略役の前進を組み合わせる。観測上で攻略役、工場担当の順に動かし、次手番の進路と両目標の期限内完了を見込める最初の組を選ぶ。工場担当は手番開始時から工場への移動が候補にある部隊に限る。
3. 両部隊がその場または移動後に正の損害を与えられる視認済みの敵を数える。攻略役が予定先から攻撃できなくなる敵を lost、占領すると攻撃できない工場担当の標的を workerShots に残す。protect はいずれかがあればその手番の分担を見送り、keep に任せる。攻撃の実行は強制しない。push は攻撃機会があっても分担を採用する。
4. 偵察等の他の命令は残し、担当のどちらかが選ばれた時点（または手番終了直前）から、攻略役の移動、工場担当の移動、工場の占領開始を順に指示する。各命令の直前に観測上の合法性を再検査し、不成立なら残りの予約を破棄する。その後の行動は keep に戻し、次手番に再計画する。

`openingTrial` は planned（組を発見）、atRisk（攻撃機会あり）、protected（見送り）、cancelled（途中解除）、advanced（前進命令）、started（工場占領命令）、changed（keep と異なる命令数）を記録する。命令の発行と実際の占領完了は別集計。初回の変更前命令を first に保存し、`--pairs` で keep との初回分岐を照合する。

`--outcomes` の survival は進路確保実験と同じラウンド間の生存指標。各ラウンド開始時の部隊IDが次のラウンド開始時に残る割合を all（全兵種）と capturers（占領可能兵種）で求める。途中で生産した部隊は次の開始時から対象とし、次の開始時がない最終区間は数えない。合流などによるIDの消失も含む。

[手番開始時の担当分担の比較結果](reviews/cpu-opening-trial.md)

## 攻略担当を複数手番にわたって維持する比較実験

`--retain` は上記の `--opening-trial protect` 専用。工場担当が予約どおり占領を開始できた場合に、同時に前進させた攻略役のIDと目標の敵司令部を軍ごとに記憶する。次の自軍手番から最大3手番、毎回の判断前に観測盤面でその組の攻略見込みを再計算し、期限内完了の見込みがあれば元の計画の代わりに使う。攻撃機会の保護や工場優先の規則は維持する。特定の移動や攻撃は強制しない。

- 目標が消滅、担当が未配置・消失、経路不明、期限内に完了できない場合は途中でも解除し、同じ命令から通常の再選定に戻す。担当を維持している間の再予約で期間は延長しない。
- 決定ログの assigned は維持を開始する組、retention はその後の再評価結果。overrode は毎回選び直した場合と担当か目標が異なることを示す。最初に命令が変わるまで、同じ観測で protect の命令も計算し、変更前の命令と番号を結果の retentionFirst に残す。
- 分析結果の retention は assignments（登録回数）、turns（維持した延べ自軍手番数）、multiple（登録後の2手番以上で維持できた登録数）、overrides（計画の違いが1回以上あった手番数）、releases（観測時の解除理由）を含む。手番途中で解除してもその手番中に一度でも維持していれば数える。再観測前の脱落や終局で解除記録がない場合がある。

```bash
args=(--multi four-homelands --count 4 --version 26 --seed 73103 --shift 1 --reverse --operation-trial route --factory-trial keep)
npm run --silent cpu:trace -- "${args[@]}" > keep.jsonl
npm run --silent cpu:trace -- "${args[@]}" --opening-trial protect > protect.jsonl
npm run --silent cpu:trace -- "${args[@]}" --opening-trial protect --retain > retain.jsonl
npm run --silent cpu:analyze -- --pairs keep.jsonl protect.jsonl protect.jsonl retain.jsonl
npm run --silent cpu:analyze -- --outcomes --episodes keep.jsonl protect.jsonl retain.jsonl
```

[新しい乱数種と担当維持の実験結果](reviews/cpu-retention.md)

### 初回の分担、行動順、偵察

- cpu:trace の `--first-opening` は `--opening-trial protect` の初回の分担完了・中止で以降の分担を止める。`--retain` は併用不可。`--rotate N` は複数軍で正順または逆順の先頭を N 軍分送る（0から軍数−1）。開始地点の `--shift` は独立に指定する。
- cpu:analyze の `--initiative` は手番開始時の攻略役が最初に選ばれるまでの前進先、攻撃対象、味方の占有を調べる。`--seats` は単独指定で同じ設定の「四つの国土」の完了ログを集計する。matrix の行は地点、列は手番順。各セルの games を分母に使う。
- `--scout` は標準難易度・均衡型の v26、範囲限定のない route 単独のログを使う。反復砲撃を受けた占領役の進入時に、偵察前後の主砲の脅威と延期の可否を outcomes.events[].escorts[].probe に記録する。saved は残り1回を仮定した感度分析。

[行動順と偵察の分析結果・再現方法](reviews/cpu-initiative.md)

### 四つの国土の比較対局

`node_modules/.bin/vite-node scripts/cpu-field-run.ts assets 834923 f 0` で1戦実行し、集計用のJSONを1行出力する。引数は方式、乱数種、正順 f または逆順 r、先頭の回転数（0〜3）。軍番号と地点は固定する。CPU v26、標準難易度・均衡型、32ラウンド。診断専用で通常対局の設定項目には追加しない。

- keep は従来の route + factory-trial keep。protect はこれに opening-trial protect を適用。
- assets は keep で手番開始時の担当の最後の前進先を味方が占める直前に、占領と攻撃の選択肢を確認して担当を先行させる。
- gun は keep に砲兵による進入延期を追加。damage は gun に他兵種を含む予測被害の比較を追加。reserve は damage に広域偵察1回の温存を追加。
- units、land、both は keep と同じ判断で、初期部隊の統一、陸地の平地化、両方を試す。

[比較条件・結果と注意点](reviews/cpu-field.md)

### 先行と進入延期の併用・他戦域への適用

`scripts/cpu-field-run.ts` の第5引数に four-homelands（既定）、canyon、marsh を指定できる。先行した担当にも被害予測を適用する方式は combined。四つの国土のレイアウト28専用の対照は swap（兵種）、funds（資金）、facilities（施設）、coast（海岸線）。従来どおり工場優先を基準にする。生産先の占有による拒否は通常CPUの手番終了に従い rejected に計上する。

keep、assets、damage は第6引数に audit（全判断）、first（最初の変更1回まで）、two（2回まで）を指定できる。回数は全軍通算。変更を打ち切ってからは keep で再判断する。changes は基準命令と実際の命令、turns は各軍手番開始時の部隊と得点、events は移動・攻撃・占領・待機、HP減少と占領区間の終了、scores は最終得点。実盤面を使う事後記録は命令選択には渡さない。

```bash
node_modules/.bin/vite-node scripts/cpu-field-run.ts damage 835231 f 0 four-homelands two
node_modules/.bin/vite-node scripts/cpu-field-run.ts combined 911347 r 1 canyon
```

[分岐の分析・戦域別の対照実験](reviews/cpu-combined.md)

### 生産拒否と移動後の選択肢

`scripts/cpu-field-run.ts` の第7引数で参加軍数（既定4）を選ぶ。第6引数の summary は集計のみ、review は生産拒否・延期・先行の事後評価を追加する。audit は命令記録も含む。prefix-N は全軍通算でN回目の判断変更まで指定方式、その後は keep で再判断する。first と two も従来どおり使用可能。2軍では緑の平原（skirmish）と中央都市の争奪（outpost）を短期20ラウンド、3軍では峡谷の関門（canyon）と湿地の突破（marsh）を標準30ラウンドで試した。引き分け時の site は null。

```bash
node_modules/.bin/vite-node scripts/cpu-field-run.ts keep 932417 f 0 skirmish review 2
node_modules/.bin/vite-node scripts/cpu-field-run.ts combined 932417 r 1 marsh review 3
node_modules/.bin/vite-node scripts/cpu-field-run.ts damage 911347 f 2 marsh prefix-2 4
```

- review.collisions は拒否された施設の占有軍・視認状況と、手番終了直前の盤上の未行動部隊別に移動・射撃・占領の可否を返す。
- review.delays は見送った移動を対局から独立して適用し、移動後の観測で攻撃対象と占領可能な施設種を記録する。到達できなかった場合などは option がない。
- review.reroutes は先行前の味方の予定先、先行直後の代替移動先数、現在地も含む攻撃対象、失った対象、同じ手番でその味方が実行した命令を返す。仮移動の結果や視界外の情報はCPUの判断に戻さない。

[機会損失・湿地での分岐・戦域別の再検証](reviews/cpu-opportunities.md)

[軍番号と初期配置、2軍の停滞、延期・先行の比較と代替生産](reviews/cpu-field-causes.md)

- 3軍の末尾引数は地点順の軍番号（既定 123）。mirror は左右反転、south は地点3の工場移設、formation は戦車と偵察車の位置交換。
- 2軍の overtime は20ラウンドの期限判定から最大40ラウンドまで続行。capital は都市占領より敵司令部進入を優先する比較。audit の events[].missed は選択後に実盤面で確認した進入・占領機会。
- horizon は今または次の手番の司令部進入と完了見込みで延期を再評価し、cover は味方の最後の射撃機会を失う先行を抑える。review.collisions[].otherSites は拒否直前に生産可能だった別施設と兵種を記録する。実盤面での確認結果はCPUに渡さない。

## 現行v26との直接比較と採否

[採否確定記録](reviews/cpu-v26.md)を参照。既定CPUを測るときは cpu-field-run.ts の方式に v26 を指定する。keep には工場優先の実験判断が含まれる。v26 は製品の選択関数を直接使い、実験用の命令差し替えを行わない。hqStarts は完了・中断・期限時の未完を含む敵司令部の占領開始数。

~~~sh
node_modules/.bin/vite-node scripts/cpu-field-run.ts v26 834923 f 0 four-homelands summary 4
node_modules/.bin/vite-node scripts/cpu-v26-report.ts
~~~

後者はリポジトリ直下から実行し、保存済み対局を照合する。historical は既存候補と現行の比較、additional は併用方式の追加分、pooled は同方式の既存分と追加分を重複なく合わせた結果。地点差、初期配置、生産失敗は別課題とし、CPUの比較に配置変更を混ぜない。
