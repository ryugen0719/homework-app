export const APP_VERSION = '1.2.0';
export const APP_RELEASE_DATE = '2027-01-02';

export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  badge?: 'latest' | 'major' | 'update';
  summary: string;
  changes: ReadonlyArray<{
    category: 'new' | 'improved' | 'security' | 'fix';
    text: string;
  }>;
}

export const RELEASE_NOTES: ReadonlyArray<ReleaseEntry> = [
  {
    version: '1.2.0',
    date: '2027-01-02',
    title: '自習室でメンバーの配置・所持アイテムを閲覧可能に',
    badge: 'latest',
    summary:
      '同じグループのメンバーが2F個人ルームに配置しているアイテムや所持済みアイテムを閲覧できるようになり、3D上のアイテムタップからも詳細を確認できるようになりました。',
    changes: [
      {
        category: 'new',
        text: '2F個人ルーム閲覧時の上部バーやアバター詳細カードに「持ち物を見る」を追加し、メンバーの「配置中」「所持済み」アイテム一覧を閲覧専用パネルで確認できるようになりました',
      },
      {
        category: 'new',
        text: '閲覧専用パネルや3D上のアイテムタップ（「詳しく見る」）から、アイテムの3D拡大プレビュー・説明・入手条件を確認できるようになりました',
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2027-01-02',
    title: 'Study Quest アカウント連携・2F個室での計測表示＆タイマー安定化',
    badge: 'update',
    summary:
      'Study Quest とのワンクリック連携・アカウント作成・相互ログインに対応し、Study Quest で計測中であることを2F個室に表示できるようになりました。あわせて自習室タイマーの安定性を見直しました。',
    changes: [
      {
        category: 'new',
        text: 'Study Quest とのワンクリックアカウントリンク、プロフィールを引き継いだリンク済みアカウント新規作成、相互ログイン（「Study Quest でログイン」）、プロフィール画面でのリンク確認／解除を追加',
      },
      {
        category: 'new',
        text: 'Study Quest のタイマー計測中、2F個室の掛札・アバター吹き出し・ネームプレート・上部HUDに「Study Quest で勉強中」と経過分数を表示（studynote 側のタイマーやランキング集計には干渉しない軽量な表示専用連携）',
      },
      {
        category: 'fix',
        text: '自習室ライブタイマーの連続操作・オフライン復帰・休憩からの再開・長時間スリープ・アカウント切替／マルチタブ同期・過去期間閲覧時の安定性を一括修正',
      },
      {
        category: 'fix',
        text: '装飾アイテム「ニュートンのゆりかご」の振り子モーションとV字ワイヤーの向きを修正',
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-31',
    title: '自習室タイマーの場所移動を改善',
    badge: 'update',
    summary: '勉強場所を移動しても計測区間を維持し、場所変更によるタイマーのわずかなずれを抑えました。',
    changes: [
      {
        category: 'fix',
        text: '勉強場所間の移動ではタイマーの基準時刻を維持し、休憩への移動・休憩からの再開時だけ経過時間を確定するよう修正',
      },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-31',
    title: 'studynote 1.0.1 タイマー・自習室・チャットの改善',
    badge: 'update',
    summary:
      '自習室でのタイマー操作と記録せずに退出する導線を整理し、場所移動やオフライン時の計測ずれを修正しました。グループチャットには既読者のプロフィールアイコン表示を追加しました。',
    changes: [
      {
        category: 'fix',
        text: '場所を移動した際に勉強時間が二重に加算される問題を修正',
      },
      {
        category: 'fix',
        text: 'オフライン・データベース利用上限時のタイマー状態を復帰後に同期するよう修正',
      },
      {
        category: 'fix',
        text: '一時停止・再開時にタイマーの付帯情報（場所・ふきだしなど）が欠ける問題を修正',
      },
      {
        category: 'new',
        text: '自習室の「退室」ボタンから「記録して退室」と「記録せずに退出」を選べるようにし、その他メニューや全画面表示からも記録を残さずに退出できるように追加',
      },
      {
        category: 'new',
        text: 'グループチャットで、自分のメッセージを誰が読んだかをプロフィールアイコンで確認できる既読表示を追加',
      },
      {
        category: 'improved',
        text: '自習室の操作ドックに一時停止・再開ボタンを追加し、一人称視点でもタイマー操作と記録せずに退出を利用可能に',
      },
      {
        category: 'improved',
        text: 'オフライン時も前回のタイマー表示を復元し、一時停止・再開時の時刻ずれを軽減',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-29',
    title: 'studynote 1.0.0 正式リリース',
    badge: 'major',
    summary:
      '誰でもアカウントを作成して友達を招待できる公開版として正式リリースしました。3D自習室、複数デバイス認証、プライバシー制御を大幅に強化しています。',
    changes: [
      {
        category: 'new',
        text: 'Googleアカウント・メールアドレス・ユーザーID＋パスワード・別端末ワンタイムコード（QR／6桁）のマルチ認証に対応',
      },
      {
        category: 'new',
        text: '招待URL（/join/コード）と6桁コードで、最大4人までの友達自習室を作成・参加・管理できる機能を追加',
      },
      {
        category: 'new',
        text: '勉強記録ごとに「タイムラインに共有 / 自分だけ（非公開）」を切り替えられるプライバシー設定を追加',
      },
      {
        category: 'new',
        text: '2階建てL字の3D自習室が組み上がるアイソメトリック・ローディングアニメーションを実装',
      },
      {
        category: 'new',
        text: 'バージョン情報・更新情報ページ（/changelog）を公開',
      },
      {
        category: 'improved',
        text: 'ログイン画面を大手サービス基準のシンプルで迷わない1カード構成へ刷新（Apple HIG / Liquid Glass 対応）',
      },
      {
        category: 'improved',
        text: 'キャラクター設定・レース表示・メンバー招待など自習室関連の設定をすべて自習室画面内へ集約し、アカウントメニューをシンプル化',
      },
      {
        category: 'improved',
        text: 'グループチャットへ一本化し、画面全体から絵文字を排除して落ち着いたアイコン表現に統一',
      },
      {
        category: 'security',
        text: 'HttpOnly 署名付きセッション Cookie、scrypt ハッシュ化、IDログインの5回連続失敗ロック・IPレート制限を導入',
      },
      {
        category: 'fix',
        text: '旧アカウント引き継ぎ時に過去の全記録・デスク設定・所属グループが即座に完全復元されるよう修正',
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-28',
    title: '3D自習室 空間拡張・場所連動タイマー',
    badge: 'update',
    summary:
      '建築ビジュアライゼーション品質の3Dジオラマへ全面再構築し、場所に応じた勉強・休憩切替とスムーズな移動アニメーションを実装しました。',
    changes: [
      {
        category: 'new',
        text: '最大4人・1.5倍サイズL字3D自習室、2F個人ルーム4部屋、直線階段、中庭ベンチと周囲の自然（木・草・花）を追加',
      },
      {
        category: 'new',
        text: '1F大机・2F個室・ラウンジ・中庭の4スポットを選ぶと自動で勉強／休憩が切り替わるタイマーを実装',
      },
      {
        category: 'improved',
        text: '窓から差し込む自然光、高精細レース板・掲示板、部屋ステータス掛札、遊び心のある小物を追加',
      },
      {
        category: 'fix',
        text: '2F個室や中庭ベンチへの移動アニメーション、他メンバーの位置ずれ、タップ判定の精度を修正',
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-15',
    title: 'デスク育成・教科別ボクセルアイテム',
    badge: 'update',
    summary:
      '勉強時間と教科に応じてボクセル小物を集め、自分だけのデスクと部屋を育てられる育成機能を追加しました。',
    changes: [
      {
        category: 'new',
        text: '全54種類のボクセルアイテムカタログと宝箱システムを追加',
      },
      {
        category: 'new',
        text: 'タイムライン投稿・リアクション・コメント通知、週間目標とクラスレースを実装',
      },
    ],
  },
];
