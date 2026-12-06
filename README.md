# 宿題ノート

先生と生徒が1対1で使う、自主学習の記録・振り返りアプリです。生徒は勉強ごとに内容を記録し、学習時間や写真を任意で添えられます。先生は日ごとに記録を確認して、スタンプと一言コメントを返せます。写真は非公開の Vercel Blob に保存し、認証済みの先生・生徒だけが閲覧できます。週の区切りと日付は日本時間で扱い、全画面を noindex にしています。

## セットアップ手順

Firebase の準備、ローカル起動、動作確認、Vercel 公開までの詳しい手順は [docs/はじめ方.md](docs/はじめ方.md) を参照してください。

初回4週間の試用で記録率と操作時間を確認する場合は [4週間試用シート](docs/4週間試用シート.md) を使います。

## Firebase と Vercel の概要

1. Firebase Console でプロジェクトを作り、Firestore Database を有効にします。Firestore は本番モードで開始します。
2. Firestore の「ルール」に次を設定して公開クライアントの読み書きを拒否します。Admin SDK はこのルールを迂回し、サーバー API から操作します。

   ```text
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} { allow read, write: if false; }
     }
   }
   ```

3. Firebase のプロジェクト設定からプロジェクト ID を控え、サービスアカウントを作成します。秘密鍵は他人に共有せず、`.env.local` にだけ保存します。
4. プロジェクト直下に `.env.local` を作り、次の値を設定します。秘密鍵内の改行は `\n` として記述します。

   ```env
   TEACHER_TOKEN=ここに先生用ランダム文字列
   STUDENT_TOKEN=ここに生徒用ランダム文字列
   FIREBASE_PROJECT_ID=FirebaseのプロジェクトID
   FIREBASE_CLIENT_EMAIL=サービスアカウントのメールアドレス
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   BLOB_READ_WRITE_TOKEN=Vercel_Blobの読み書きトークン
   ```

   画像提出を使うには、Vercel Storage で **Private** の Blob ストアを作成してこのプロジェクトに接続し、`BLOB_READ_WRITE_TOKEN` をローカルと Vercel の各環境に設定します。証拠画像は JPEG、PNG、WebP、1枚5MBまでです。

5. トークンはそれぞれ別の長いランダム値にします。PowerShell で作る場合は `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` を2回実行します。先生用 URL は `/t/先生用トークン`、生徒用 URL は `/s/生徒用トークン` です。URL は秘密情報として本人以外に共有しないでください。
6. `npm run dev` を実行して先生用・生徒用 URL を確認します。公開前に値を Vercel の Project Settings → Environment Variables に登録します。
7. GitHub に push し、Vercel でリポジトリを Import して Deploy します。環境変数を変更した場合は再デプロイします。

## 現在の実装範囲

勉強ごとの記録、任意の学習時間・写真、日別の先生のフィードバック、記録の編集・削除、トークン照合 API、Firestore の日単位保存、PWA マニフェスト、**時系列で振り返るタイムラインビュー**、**学習成果と習慣を可視化する勉強統計ダッシュボード**を含みます。以前の週課題・実績データは保存されたままですが、新しい画面には表示されません。

## 外部アプリからの記録追加

生徒プロフィールの「ほかのアプリとの連携」から連携キーを発行し、外部アプリのサーバー側だけに保存してください。連携先から次の API に `Authorization: Bearer <連携キー>` を付けて JSON を POST します。キーは記録追加専用で、発行した生徒自身の記録にのみ追加できます。キーはプロフィールからいつでも無効化できます。

`POST /api/integrations/records`

```json
{ "date": "2026-12-06", "content": "英単語を20個練習", "minutes": 15 }
```

`date` は日本時間の今日または昨日、`content` は1〜1000文字、`minutes` は省略可能（1〜1440分）です。成功時は HTTP 201 と記録 ID を返します。ブラウザーに連携キーを埋め込まず、連携先のサーバーから呼び出してください。
