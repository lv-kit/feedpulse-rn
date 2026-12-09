# @stargazy/feedpulse-rn

Feedpulse React Native SDK。ヘッドレス（UI・スクリーンショットは含まない）。

- 設定取得（`GET /v1/config`）とローカル保存（失敗時は前回値）
- アプリ証明（iOS: App Attest、Android: Play Integrity）とセッション管理
- 項目定義に基づく入力検証、`POST /v1/submit`（冪等キー・再送）、`identify`
- 該当箇所ピッカー（`context.auto.target`）

## 導入

> **利用には Feedpulse への登録が必要。** SDK を使う前に <https://feedpulse.stargazy.xyz/> でアカウントを登録し、プロジェクトを作成して公開鍵（`pk_`）を発行する。さらに、プロジェクトに**アプリを登録**する（iOS: bundle ID と Apple Team ID、Android: package name と署名証明書の SHA-256）。未登録のアプリは `app_not_registered` になる。

要件: React Native（`react` / `react-native` は peerDependencies）、iOS 15.0 以上、Android minSdk 24 以上。ネイティブモジュールを含むので Expo Go では動かない（Expo は development build / prebuild が必要）。

### 1. JS パッケージを入れる

```bash
npm install @stargazy/feedpulse-rn
# または yarn add @stargazy/feedpulse-rn
```

### 2. iOS

`ios/Podfile` に、ネイティブ SDK（`Feedpulse`）を Git のタグで指定して追加する（CocoaPods のトランクには未公開）。

```ruby
pod 'Feedpulse', :git => 'https://github.com/stargazy-xyz/feedpulse-ios.git', :tag => '0.3.1'
```

```bash
cd ios && pod install
```

### 3. Android

ネイティブ SDK（`com.feedpulse:feedpulse-picker:0.4.0`）は GitHub Packages にある。`read:packages` 権限のトークンを `~/.gradle/gradle.properties` に書く（コミットしない）。

```properties
gpr.user=<GitHub のユーザー名>
gpr.key=<read:packages 権限のトークン>
```

`android/build.gradle` の `allprojects.repositories` に追加する。

```groovy
maven {
    url = uri("https://maven.pkg.github.com/stargazy-xyz/feedpulse-android")
    credentials {
        username = project.findProperty("gpr.user")
        password = project.findProperty("gpr.key")
    }
}
```

`feedpulse-picker` 0.4.0 は Kotlin 2.5.0 でビルドされているため、利用アプリも Kotlin 2.5.0 を使う。React Native 0.88 の既定は Kotlin 2.2.0 で、そのままだと `:stargazy_feedpulse-rn:compileDebugKotlin` が `Module was compiled with an incompatible version of Kotlin` で失敗する。`android/build.gradle` の `buildscript` で版を指定する。

```groovy
buildscript {
    ext {
        kotlinVersion = "2.5.0"
    }
    dependencies {
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.5.0")
    }
}
```

テンプレートの `ext` と `dependencies` にある他の項目は残し、`kotlinVersion` と `kotlin-gradle-plugin` の行だけを書き換える。

### 4. ビルドし直す

JS のみの再読み込みでは反映されない。`npx react-native run-ios` / `run-android`（または Xcode / Android Studio のビルド）でネイティブを再ビルドする。

### 5. プラットフォーム設定

- **iOS**: Xcode の Signing & Capabilities で **App Attest** を有効にする（entitlement `com.apple.developer.devicecheck.appattest-environment`。開発ビルドは `development`、配布は `production`）。サーバー側で開発環境の許可（`APPLE_APP_ATTEST_ALLOW_DEVELOPMENT`）が必要。シミュレーターは App Attest 非対応（`attestation_unavailable`）。
- **Android**: Play Console でアプリに **Play Integrity API** を有効にし、Google Cloud プロジェクトを紐づける。トークン要求を特定のプロジェクトに結び付けるときは、利用アプリの `android/app/src/main/AndroidManifest.xml` の `<application>` に、プロジェクト番号（数値）を `<meta-data android:name="dev.feedpulse.CLOUD_PROJECT_NUMBER" android:value="123456789012" />` で書く。未設定ならプロジェクトを指定せずに要求する。数値でない値だと `attest` が失敗する（`attestation_unavailable`）。Google Play 配信（内部テスト含む）の署名で判定される。エミュレーターや Play ストアの無い端末は `attestation_unavailable`。

## 使い方

```ts
import { configure, identify, refreshConfig, submit, pickTarget, FeedpulseError } from '@stargazy/feedpulse-rn';

// 1. 起動時に 1 回。baseUrl の既定は本番。
//    baseUrl は https、または http で localhost / 127.0.0.1 / 10.0.2.2 のみ。認証情報・query・fragment は含められない。
configure({ publicKey: 'pk_...' });

// 2. 項目定義を取得（失敗時は前回値。isStale で判別）
const config = await refreshConfig();
const form = config.forms.find((f) => f.slug === 'bug')!;

// 3. ログイン中のユーザーを紐づける（任意）。顧客バックエンドが sk_ で署名した JWT をそのまま渡す。
identify(jwtFromYourBackend); // null で解除

// 4. 送信。入力は項目定義で事前検証され、不正なら送らず invalid_fields を投げる。
try {
  const receipt = await submit({
    formId: form.id,
    // キーは項目定義のブロック ID（`b_` + 英数字 8 文字）。ラベルはフォームの定義に合わせる。
    fields: {
      [form.blocks.find((b) => b.label === '件名')!.id]: 'ログインできない',
      [form.blocks.find((b) => b.label === '重要度')!.id]: 'high', // select / radio は options の value
    },
    target, // pickTarget の結果（任意）。form.allowTarget のときだけ送る
    custom: { plan: 'pro' }, // context.custom（任意）
  });
} catch (e) {
  if (e instanceof FeedpulseError) {
    switch (e.code) {
      case 'invalid_fields': // e.fieldErrors: ブロック ID → 'required' | 'too_long' | ...
      case 'identity_invalid': // e.identityCode: 'expired' など
      case 'rate_limited': // e.retryAfterSeconds
      default:
        break;
    }
  }
}
```

### アプリのバージョン情報

`submit` は `context.app`（`version` / `build` / `environment` / `sdk`）を送る。値が空・取得できない項目は送らない。

- `version` / `build`: ネイティブ側がアプリのバイナリ版を読む（iOS は `CFBundleShortVersionString` / `CFBundleVersion`、Android は `versionName` / `longVersionCode`）。`configure` の `appVersion` / `appBuild` を指定するとそちらを優先する（例: `package.json` の `version`）。
- `environment`: `configure` の `environment`（`production` / `staging` など）を指定したときだけ送る。自動検出はしない。
- `sdk`: 常に `react-native`。
- 各値は 64 文字以内。超えた値は送らない。

```ts
configure({ publicKey: 'pk_...', appVersion: '1.1.0', appBuild: 45, environment: 'staging' });
```

### 公開 API

- `configure({ publicKey, baseUrl?, appVersion?, appBuild?, environment? })` / `identify(token)` / `refreshConfig()` / `submit({ formId, fields, target?, custom?, idempotencyKey? })`。`Feedpulse.configure(...)` の形でも呼べる。
- `FeedpulseClient`（`getClient()` / `configure` の戻り値）: 上記の本体。`config` / `lastError` / `loadCachedConfig()`。
- 型: `FeedpulseConfig` / `FeedpulseForm` / `FeedpulseBlock` / `SubmitReceipt` / `FieldValues`。
- `FeedpulseError`（`code: FeedpulseErrorCode`、`httpStatus`、`fieldErrors`、`identityCode`、`retryAfterSeconds`、`isRetryable`）。`code` は契約のエラーコード（`invalid_fields` / `identity_invalid` / `rate_limited` / `app_not_registered` / `attestation_failed` など）と、SDK 側の `not_configured` / `network` / `attestation_unavailable` / `unexpected_response`。
- 差し替え口: `AppAttestor`（既定は `NativeAppAttestor`。`DevInsecureAttestor` はローカル開発サーバー専用）、`FeedpulseTransport`（既定は `fetch`）、`ConfigStore`（既定は `NativeConfigStore`）。
- `validateFields(form, fields)`: 入力検証。値の型は short_text / long_text / email / select / radio = `string`、number / rating = `number`、checkbox = `string[]`。image / file は添付のアップロードに未対応で、値はアップロード ID（小文字 UUID）の `string[]`。形式・重複・個数（`maxFiles`）だけを検証する（ファイルの中身・サイズ・種別はサーバーが判定）。

### 挙動

- セッションは 900 秒有効。期限の 60 秒前に取り直し、`invalid_session` なら取り直して 1 回だけやり直す。challenge の期限切れも 1 回だけやり直す。
- `submit` は同じ冪等キーで再送する。対象は通信失敗・429・5xx で、最大 3 回試行（初回 + 再送 2 回。待ち時間は 1 秒から倍々、429 は `Retry-After` を優先、上限 120 秒）。キーはアプリ側から渡すこともできる（`^[A-Za-z0-9_-]{16,64}$`）。
- config のローカル保存は、依存を増やさないためこのパッケージのネイティブモジュール（iOS: UserDefaults、Android: SharedPreferences）に保存する。ネイティブが使えないときはメモリだけ。保存値から復元した config は `isStale: true`。保存値が古くて入力検証に落ちたときは、最新の定義を取り直してから判定する。
- iOS は端末鍵 ID を UserDefaults に保存し、初回だけ attestation、以降は assertion を送る。サーバーが `attestation_failed` を返したら保存した鍵を捨てる。
- `Origin` ヘッダーは付けない。`X-FeedPulse-Platform` と `Authorization: Bearer` でネイティブ経路として扱われる。
- 画像・ファイル添付は未対応。

## 該当箇所ピッカー

```ts
import { pickTarget } from '@stargazy/feedpulse-rn';

const target = await pickTarget({ screen: 'Checkout' }); // キャンセル時は null
// submit の context.auto.target にそのまま載せる
```

- `testID` を付けた要素をタップすると `target.id` に入る（iOS: accessibilityIdentifier、Android: View tag）。
- 中の文字や子要素をタップしても親の `testID` を `id` にしたいときは、その `View` に `collapsable={false}` を付ける。付けないと、新アーキテクチャ（Fabric）のビュー平坦化で子が親の階層から外れ、子だけが選ばれて `id` が付かない。
- `target.platform` は常に `react-native`。
- 入力値は取得しない。`label` は先頭80文字をネイティブへ要求（上限200）。
- エラー: `FeedpulsePickError` (`unavailable` / `already_picking` / `invalid_target` / `native_error`)。
- `cancelPickTarget()` で実行中のピッカーを閉じる（`pickTarget` は null で解決）。

## ネイティブ依存
- iOS: `Feedpulse`（CocoaPods, stargazy-xyz/feedpulse-ios）に依存する。トランクには未公開なので、利用アプリの `ios/Podfile` に次を追加する。

```ruby
pod 'Feedpulse', :git => 'https://github.com/stargazy-xyz/feedpulse-ios.git', :tag => '0.3.1'
```
- Android: `com.feedpulse:feedpulse-picker:0.4.0` に依存する。GitHub Packages（`https://maven.pkg.github.com/stargazy-xyz/feedpulse-android`）から取得するので、利用アプリの `android/build.gradle` の `allprojects.repositories` に次を追加する（`read:packages` 権限のトークンが要る）。

```groovy
maven {
    url = uri("https://maven.pkg.github.com/stargazy-xyz/feedpulse-android")
    credentials {
        username = project.findProperty("gpr.user")
        password = project.findProperty("gpr.key")
    }
}
```
- `feedpulse-picker` 0.4.0 は Kotlin 2.5.0 / AGP 9.5.3 でビルドされている。利用アプリの Kotlin は 2.5.0 を指定する（導入手順の「3. Android」）。
- アプリ証明用に、iOS は DeviceCheck / CryptoKit（OS 標準）をリンクし、Android は `com.google.android.play:integrity:1.6.0`（Maven Central / Google）に依存する。
- 最低 iOS は 15.0（iOS SDK に合わせる）。
- 上限値 (`TARGET_LIMITS`) は web main の `packages/shared/src/context.ts` と一致済み（id 128 / label 200 / screen,path 512）。サーバーは id・path 超過で target ごと捨てる。screen は上限超過、または `Settings:Profile` のように http / https 以外の scheme 付きなら screen だけを送らない（target は残る）。

## 検証範囲

契約 fixture を使った単体テスト（HTTP とアプリ証明を差し替え）、`oxlint`、`tsc`、`npm pack --dry-run` はリリース前にローカルで確認している（検証用CIは置かない）。ネイティブコード（Swift / Kotlin）は、React Native 0.88.2 のアプリで Android の debug ビルド（Kotlin 2.5.0）と iOS シミュレーター向け Debug ビルドが通ることを確認している。**実行時の動作、release ビルド、実機の App Attest / Play Integrity は未検証**（実機・実サーバーでの疎通は手作業で確認が必要）。

テストは web の契約 fixture（`src/__tests__/fixtures/contract.json`。正本は feedpulse-web の `packages/shared/src/native/fixtures/`）を読み、HTTP とアプリ証明を差し替えて検証する。
