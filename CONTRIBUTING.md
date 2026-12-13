# Contributing to MiniStr

Issue reports and pull requests are welcome.

## Before opening a pull request

1. Start from the latest `main` and keep each pull request focused.
2. Run `npm ci`, `npm run typecheck:test`, `npm test`, and `npm run build`.
3. Do not include API keys, tokens, passwords, private keys, local `.env` files, personal data, or links to private coding sessions in commits, commit messages, issue comments, or pull-request descriptions.
4. Run `npm run check:links` to confirm no commit message links to a private coding session. Some tools add such a link automatically, so check even when you did not write one by hand. Reword an offending message with `git commit --amend`, or with `git rebase -i` for older commits.
5. Explain the user-visible change and the checks you ran.

## CPU match regressions

1. Pin the commit, map and setup versions, CPU, rules, limit, seed, difficulty and turn order. Reproduce the report with the starting sites swapped. In parallel, ask an independent read-only reviewer to specify one observable invariant before editing.
2. Record what the player could legally do from the observation and what the CPU actually chose. Test the earliest decision that distinguishes the fix from a failing control. Keep the old failure in the report.
3. Run the same comparison on unused seeds. Check old records, same-condition rematches and unaffected modes. Have the reviewer verify the candidate commit and failing control independently.
4. Include one case, one invariant, one unknown, the commands, the review target and results (including regressions) in the PR. See the [strait example](docs/reviews/strait-opening-regression.md).

## CI for forks

Pull requests from forks run the same validation workflow as branches in this repository. Verification uses GitHub's `pull_request` event with read-only `contents` permission and no repository secrets. Pages deployment runs only for a push or manual run on current `main`, after every validation job succeeds. Manual feature runs validate without deploying. See [dependency and CI operations](docs/ci-maintenance.md).

CI also scans the commit messages a pull request adds and fails when one links to a private coding session, so the rule above is enforced rather than only documented.

## Reporting a security issue

Please do not open a public issue for a suspected secret or private-session disclosure. Contact the repository owner privately with the affected URL or commit reference, without reposting the sensitive value.
