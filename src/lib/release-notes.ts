export const APP_VERSION = '1.0.0';
export const APP_RELEASE_DATE = '2026-12-29';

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
    version: '1.0.0',
    date: '2026-12-29',
    title: '宿題ノート 1.0.0 正式リリース',
    badge: 'latest',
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
        text: '全54種類のボクセルアイテムカタログと宝箱システム、デスクギャラリー（/desk-gallery）を追加',
      },
      {
        category: 'new',
        text: 'タイムライン投稿・リアクション・コメント通知、週間目標とクラスレースを実装',
      },
    ],
  },
];
