# FeedPulse React Native — エージェント向けガイド

FeedPulse（Cloudflare Workers 上のフィードバック収集・配信 SaaS）の React Native 向けクライアント。React Native ベースのクロスプラットフォームアプリ。
バックエンド API は `stargazy-xyz/feedpulse-web` の `apps/ingest`（公開 API）。API の仕様変更はそちらを正とする。

定義されていないコマンドを推測で書かない。

## 構成

- `src/`: TypeScript の SDK 本体（公開 API は `src/index.ts`。`package.json` の `main` / `types` は `src/index.ts` を直接指す。ビルド成果物は無い）
- `src/__tests__/`: Jest のテスト。`fixtures/contract.json` が API 契約 fixture
- `ios/`・`android/`・`feedpulse-react-native.podspec`: ネイティブ側（target picker 等）。iOS は `Feedpulse` Pod（`stargazy-xyz/feedpulse-ios`）、Android は `com.feedpulse:feedpulse-picker`（`stargazy-xyz/feedpulse-android`）の版に依存する。版は `podspec` と `android/build.gradle` で指定する

## 検証

`package.json` のスクリプト（`lint` は oxlint、`typecheck` は TypeScript 7 の `tsc`、`test` は Jest + `@swc/jest`）と `npm pack --dry-run` だけが定義済みのコマンド。デプロイ作業以外の検証用CI（GitHub Actions 等）は作らない。PR 作成前に `npm run lint`、`npm run typecheck`、`npm test`、`npm pack --dry-run` をローカルで実行し、すべて成功させる。実行できない場合や失敗した場合は PR を作成しない。CI を追加してよいのはデプロイ作業だけ。Branch protection に必須の `CI` ステータスチェックが設定されている場合は外す。

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm pack --dry-run
```

上記が見るのは JS のみ。`ios/`・`android/` を変えたときは実機・実アプリで確認し、確認できなかったことは PR に書く。

## API 契約

- 正本は `stargazy-xyz/feedpulse-web` の `apps/ingest` と `packages/shared/src/native/fixtures/contract.json`。`src/__tests__/fixtures/contract.json` はその複製で、`contract.test.ts` がサーバーのモックとして読む
- fixture をこのリポジトリで編集しない。API が変わるときは web 側を直してから複製を差し替える
- 契約テストが落ちたら、テストや fixture を合わせて通すのではなく、web 側の契約との差を先に確認する

## リリース

手順は [RELEASING.md](RELEASING.md)。`npm publish` と tag の push はメンテナだけが行う（公開は取り消しにくい）。エージェントは `package.json` の `version` と `CHANGELOG.md` の更新、PR までを担当し、公開・tag 付けはしない。

## merge の追加停止条件

PR は、次のときも merge せず、状況をユーザーへ報告する（`.agents/rules/worktree-pr-merge.md` の停止条件に加える）。

- `ios/`・`android/`・`feedpulse-react-native.podspec` を変えていて、変えた側のプラットフォームの実アプリでのビルド成功を確認できていない

## 常時守ること（最小ダイジェスト）

- 推測で実装しない。仕様・挙動が不明なときはコードと README で確認するか、ユーザーへ確認する
- 依頼されたスコープを超えて変更しない。範囲外の問題は報告にとどめる
- force-push 禁止、rebase 禁止、`git commit --no-verify` 禁止。`main` への取り込みは merge
- 秘密値・署名鍵・証明書・プロビジョニングプロファイルをコミットしない
- 本番環境・本番データには接続しない
- タグ付けと公開（リリース）はメンテナだけが行う。エージェントはタグを打たず、公開しない
- PR 本文に `Closes` / `Fixes` / `Resolves` を勝手に書かない（Issue のクローズはメンテナが判断する）
- PR の merge は `.agents/rules/worktree-pr-merge.md` に従う。未対応の PR コメントやブロッキング指摘が残るとき、本番デプロイ・課金ジョブの起動・第三者リソースや認証情報の変更を伴うときは merge せず報告する。このファイルに追加の停止条件があれば併せて守る

## 状況別に読むルール

規則の本文は `.agents/rules/` にある。`CLAUDE.md` の `@AGENTS.md` では読み込まれず、Codex など他のエージェントも自動では読まないので、次の状況になったら自分で該当ファイルを読む。

- ブランチを切る・コミットする・push する、Issue・PR・コミットメッセージを書く前: `.agents/rules/git-workflow.md`
- 変更を終えてコミット・PR 作成に進むとき（PR 本文を書く前を含む）: `.agents/rules/delivery-and-pr.md`
- 秘密値・認証情報・本番環境・本番データに関わる作業の前: `.agents/rules/secrets-and-safety.md`
- コードやファイルを広く検索・探索する前、サブエージェントへ委譲する前: `.agents/rules/context-saving.md`
- PR の merge の可否を判断するとき、作業を終えて worktree を片付けるとき: `.agents/rules/worktree-pr-merge.md`
- docs・README・仕様書を書く・直す前: `.agents/rules/spec-docs.md`
- コードレビュー（ocr）を実行する前: `.agents/rules/code-review.md` と `.agents/rules/code-review-excluded-files.md`

## 質問の形式

- 不明点が判断・実装に影響するなら、必ずユーザーに確認する。質問は1つずつ、ボタン、ラジオボタン、チェックボックスなど、タップで回答できる選択式で行う。
