'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Coffee,
  DoorClosed,
  Gift,
  Lock,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  Trees,
  Users,
} from 'lucide-react';
import AmbientParticles from './AmbientParticles';
import StudyRoomLoader from './study-room/StudyRoomLoader';
import { useVoxelThumbnails } from './study-room/voxelThumbnailCache';
import type { ZoomCommand } from './study-room/StudyRoom3D';
import type { StudyRoomMember } from './study-room/types';
import { DESK_ITEMS, type StudySpot } from '../lib/study-desk';
import { APP_VERSION } from '../lib/release-notes';

const StudyRoom3D = dynamic(
  () => import('./study-room/StudyRoom3D'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-card">
        <StudyRoomLoader variant="preview" label="3D自習室を読み込んでいます" />
      </div>
    ),
  }
);

const HERO_MEMBERS: StudyRoomMember[] = [
  {
    studentId: 'showcase-aoi',
    displayName: 'あおい',
    color: '#536C80',
    icon: '',
    isMe: false,
    status: 'running',
    studySpot: 'communal',
    liveElapsedSec: 2520,
    studyNote: '数学Ⅰ',
    studyMinutes: 215,
    studyPoints: 235,
    rank: 1,
    isTied: false,
    hasScore: true,
    goalReached: true,
    avatarConfig: {
      hairStyle: 1,
      hairColor: '#3E3028',
      outfitStyle: 1,
      outfitColor: '#2563EB',
      skinTone: 'light',
      glasses: false,
    },
    deskConfig: {
      level: 4,
      totalMinutes: 640,
      equipped: {
        mat: 'sp_mat_starry',
        lamp: 'ma_lamp_drafter',
        leftProp: 'jp_left_fountain_pen',
        rightProp: 'ma_right_calc',
        symbol: 'sp_armillary',
      },
    },
  },
  {
    studentId: 'showcase-haru',
    displayName: 'はる',
    color: '#829E91',
    icon: '',
    isMe: false,
    status: 'running',
    studySpot: 'personal',
    liveElapsedSec: 1680,
    studyNote: '古文',
    studyMinutes: 160,
    studyPoints: 180,
    rank: 2,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 2,
      hairColor: '#5B402E',
      outfitStyle: 0,
      outfitColor: '#0F766E',
      skinTone: 'light',
      glasses: true,
    },
    deskConfig: {
      level: 3,
      totalMinutes: 420,
      equipped: {
        mat: 'jp_mat_manuscript',
        lamp: 'jp_lamp_andon',
        leftProp: 'jp_left_fountain_pen',
        symbol: 'jp_sym_sakura_bonsai',
      },
    },
  },
  {
    studentId: 'showcase-ren',
    displayName: 'れん',
    color: '#8F6A58',
    icon: '',
    isMe: false,
    status: 'idle',
    studySpot: 'lounge',
    liveElapsedSec: 0,
    studyNote: '',
    studyMinutes: 120,
    studyPoints: 135,
    rank: 3,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 0,
      hairColor: '#2B2B2B',
      outfitStyle: 2,
      outfitColor: '#D97706',
      skinTone: 'medium',
      glasses: false,
    },
    deskConfig: {
      level: 2,
      totalMinutes: 260,
      equipped: {
        mat: 'en_mat_parchment',
        lamp: 'en_lamp_bankers',
        leftProp: 'en_left_dictionary',
        symbol: 'en_rare_owl',
      },
    },
  },
];

const SPOTS: ReadonlyArray<{
  id: StudySpot;
  label: string;
  floor: string;
  mode: 'study' | 'rest';
  modeLabel: string;
  description: string;
  timerState: string;
  icon: typeof BookOpen;
}> = [
  {
    id: 'communal',
    label: '1F 大机',
    floor: '1F',
    mode: 'study',
    modeLabel: '勉強モード',
    description: 'みんなと机を囲んで集中するメインスペース。大きな窓から光が差し込みます。',
    timerState: '計測中 · 42:00',
    icon: BookOpen,
  },
  {
    id: 'personal',
    label: '2F 個室',
    floor: '2F',
    mode: 'study',
    modeLabel: '勉強モード',
    description: '集めたボクセル小物で飾れる自分だけの空間。集中したいときにもぴったり。',
    timerState: '計測中 · 42:00',
    icon: DoorClosed,
  },
  {
    id: 'lounge',
    label: 'ラウンジ',
    floor: '1F',
    mode: 'rest',
    modeLabel: '休憩モード',
    description: 'ソファでひと息。ここに移動すると勉強タイマーが自動で一時停止します。',
    timerState: '自動一時停止',
    icon: Coffee,
  },
  {
    id: 'courtyard',
    label: '中庭ベンチ',
    floor: '屋外',
    mode: 'rest',
    modeLabel: '休憩モード',
    description: '木のベンチでリフレッシュ。友達の画面にも休憩中の姿が表示されます。',
    timerState: '自動一時停止',
    icon: Trees,
  },
];

const FEATURED_ITEM_IDS = [
  'sp_armillary',
  'jp_sym_sakura_bonsai',
  'en_rare_owl',
  'ma_right_calc',
  'en_lamp_bankers',
  'sp_mat_starry',
] as const;

const FEATURED_CATEGORY_LABELS: Record<string, string> = {
  special: 'スペシャル',
  japanese: '国語',
  english: '英語',
  math: '数学',
};

const HERO_ZOOM_COMMAND: ZoomCommand = { seq: 0, action: 'reset' };

const HOW_IT_WORKS = [
  {
    step: 'STEP 1',
    icon: MapPin,
    title: '場所を選んで勉強スタート',
    body: '1F大机や2F個室に入るとタイマーが開始。ラウンジや中庭に移動するだけで休憩モードに切り替わります。',
  },
  {
    step: 'STEP 2',
    icon: Gift,
    title: '教科ごとの宝箱から小物を獲得',
    body: `記録した教科に応じて全${DESK_ITEMS.length}種のボクセル小物が解放。獲得したアイテムで2Fの自分だけの部屋を飾れます。`,
  },
  {
    step: 'STEP 3',
    icon: Users,
    title: '友達とほどよい距離感で継続',
    body: '6文字の招待リンクで最大4人が同じ空間へ。公開範囲の切り替えやスマホ・PC間の移行もかんたんです。',
  },
] as const;

const HIGHLIGHTS = [
  {
    icon: Users,
    title: '招待コードで友達と最大4人',
    body: '6文字の招待リンクを送るだけで同じ自習室に合流。身内だけで静かに続けられます。',
  },
  {
    icon: Lock,
    title: '記録ごとに公開範囲を選択',
    body: '「タイムラインに共有」をオフにすれば、自分だけの勉強ログとして非公開のまま残せます。',
  },
  {
    icon: ShieldCheck,
    title: 'スマホ・iPad・PCをシームレスに',
    body: 'Google・メールに加えて、ID＋パスワードや3分限りのQRコードログインに対応しています。',
  },
] as const;

export default function LandingView() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [selectedSpot, setSelectedSpot] = useState<StudySpot>('communal');
  const thumbnails = useVoxelThumbnails(true);

  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.getAttribute('data-theme');
      setTheme(current === 'dark' ? 'dark' : 'light');
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('theme', next);
    } catch {
      // ignore storage errors
    }
  }

  const featuredItems = useMemo(() => {
    const byId = new Map(DESK_ITEMS.map((item) => [item.id, item]));
    return FEATURED_ITEM_IDS.map((id) => byId.get(id)).filter(
      (item): item is (typeof DESK_ITEMS)[number] => Boolean(item)
    );
  }, []);

  const activeSpot = SPOTS.find((s) => s.id === selectedSpot) ?? SPOTS[0];
  const heroTimeMode = theme === 'dark' ? 'evening' : 'day';

  return (
    <div className="relative min-h-screen bg-canvas text-ink">
      <AmbientParticles theme={theme} />

      <header className="glass-bar sticky top-0 z-30 w-full !border-b-0">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 select-none transition hover:opacity-85"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-white shadow-xs">
              <img
                src="/logo.png"
                alt=""
                width={20}
                height={20}
                className="object-contain"
              />
            </span>
            <span className="text-[16px] font-extrabold tracking-[-0.03em] text-ink">
              studynote
            </span>
          </Link>

          <nav className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/demo"
              className="inline-flex h-9 items-center justify-center rounded-xl px-3 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
            >
              <span className="sm:hidden">デモ</span>
              <span className="hidden sm:inline">デモを体験</span>
            </Link>
            <Link
              href="/changelog"
              className="hidden h-9 items-center justify-center rounded-xl px-3 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink md:inline-flex"
            >
              更新情報
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
              className="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-card-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            >
              {theme === 'dark' ? <Sun size={18} strokeWidth={1.9} /> : <Moon size={18} strokeWidth={1.9} />}
            </button>
            <Link
              href="/login"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-primary-fill px-4 text-xs font-semibold text-white transition hover:bg-primary-hover"
            >
              ログイン
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        {/* Section 1: Hero */}
        <section className="pb-12 pt-10 sm:pb-16 sm:pt-14 lg:pb-20 lg:pt-16">
          <div className="max-w-2xl">
            <h1 className="m-0 text-[30px] font-extrabold leading-[1.16] tracking-[-0.03em] text-ink [text-wrap:balance] sm:text-5xl">
              友達と集まる、3D自習室と学習ノート
            </h1>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full bg-card/90 px-3.5 py-1.5 text-xs font-medium text-muted shadow-xs">
                最大4人の2階建て3D空間
              </span>
              <span className="inline-flex items-center rounded-full bg-card/90 px-3.5 py-1.5 text-xs font-medium text-muted shadow-xs">
                全{DESK_ITEMS.length}種のボクセル小物
              </span>
              <span className="inline-flex items-center rounded-full bg-card/90 px-3.5 py-1.5 text-xs font-medium text-muted shadow-xs">
                スマホ・iPad・PC対応
              </span>
            </div>
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover sm:h-11 sm:w-auto"
              >
                無料ではじめる
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/demo"
                className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-card px-5 text-sm font-semibold text-ink shadow-xs transition hover:bg-card-subtle sm:h-11 sm:w-auto"
              >
                登録なしでデモを体験
              </Link>
            </div>
          </div>

          <div className="mt-8 h-[270px] w-full overflow-hidden rounded-[24px] bg-card shadow-[0_18px_50px_-24px_rgba(15,23,42,0.18)] sm:mt-11 sm:h-[440px] lg:h-[520px]">
            <StudyRoom3D
              members={HERO_MEMBERS}
              timeMode={heroTimeMode}
              autoRotate
              enterTrigger={0}
              focusedStudentId={null}
              onSelectStudent={() => {}}
              zoomCommand={HERO_ZOOM_COMMAND}
              canControl={false}
              compact
            />
          </div>
        </section>

        {/* Section 2: 3-Step Explanation */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="max-w-xl">
            <h2 className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-3xl">
              勉強が続く、3つの仕組み
            </h2>
            <p className="m-0 mt-2.5 text-sm leading-relaxed text-muted sm:text-[15px]">
              記録をつけるだけで、空間・アイテム・友達とのつながりが自然に育っていきます。
            </p>
          </div>
          <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-[24px] bg-card p-6 shadow-[0_8px_30px_-20px_rgba(15,23,42,0.14)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon size={22} strokeWidth={1.85} className="text-primary" aria-hidden="true" />
                    <span className="font-mono text-[11px] font-bold tracking-wider text-muted">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="m-0 mt-5 text-base font-bold tracking-tight text-ink">
                    {item.title}
                  </h3>
                  <p className="m-0 mt-2 text-sm leading-relaxed text-muted">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 3: 4 Spots & Auto Timer */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="lg:col-span-5">
              <h2 className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-3xl">
                場所を選ぶだけで、
                <br className="hidden lg:block" />
                勉強と休憩が切り替わる
              </h2>
              <p className="m-0 mt-3 text-sm leading-relaxed text-muted sm:text-[15px]">
                手動でステータスを切り替える必要はありません。1F大机や2F個室に座れば計測が進み、ラウンジや中庭ベンチへ移動すると自動で休憩モードに切り替わります。
              </p>
              <div className="mt-6">
                <Link
                  href="/demo"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                >
                  デモで移動を試してみる
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-[24px] bg-card-elevated p-5 shadow-[0_12px_40px_-24px_rgba(15,23,42,0.16)] sm:p-6">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {SPOTS.map((spot) => {
                    const Icon = spot.icon;
                    const active = spot.id === selectedSpot;
                    return (
                      <button
                        key={spot.id}
                        type="button"
                        onClick={() => setSelectedSpot(spot.id)}
                        className={`flex min-h-[88px] flex-col items-start justify-between gap-3 rounded-2xl p-3.5 text-left transition cursor-pointer ${
                          active
                            ? 'bg-primary-soft text-ink shadow-xs'
                            : 'bg-canvas text-muted hover:bg-card-subtle hover:text-ink'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <Icon
                            size={19}
                            strokeWidth={1.9}
                            className={active ? 'text-primary' : 'text-muted'}
                            aria-hidden="true"
                          />
                          <span className="text-[11px] font-semibold tabular-nums">
                            {spot.floor}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-ink">
                          {spot.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-ink">
                        {activeSpot.label}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          activeSpot.mode === 'study'
                            ? 'bg-primary-soft text-primary-ink'
                            : 'bg-reward-soft text-reward-ink'
                        }`}
                      >
                        {activeSpot.modeLabel}
                      </span>
                    </div>
                    <p className="m-0 mt-1.5 text-xs leading-relaxed text-muted sm:text-[13px]">
                      {activeSpot.description}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl bg-card px-3.5 py-2 font-mono text-xs font-bold text-ink shadow-xs tabular-nums">
                    {activeSpot.timerState}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: 54 Voxel Items */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              <h2 className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-3xl">
                教科ごとに集まる、全{DESK_ITEMS.length}種のボクセル小物
              </h2>
              <p className="m-0 mt-2.5 text-sm leading-relaxed text-muted sm:text-[15px]">
                国語・数学・英語・理科・社会など教科ごとに異なるアイテムを収録。獲得した小物は2Fの個人部屋に自由に配置できます。
              </p>
            </div>
            <Link
              href="/demo"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 self-start text-sm font-semibold text-primary hover:underline sm:self-auto"
            >
              デモで模様替えを試す
              <ArrowRight size={15} />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {featuredItems.map((item) => {
              const thumb = thumbnails[item.id];
              return (
                <div
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-[0_6px_24px_-18px_rgba(15,23,42,0.16)] transition hover:shadow-[0_12px_32px_-18px_rgba(15,23,42,0.22)]"
                >
                  <div className="grid aspect-square place-items-center bg-card-subtle/50 p-3">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-xl bg-card-subtle animate-pulse" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 px-3.5 py-3">
                    <span className="text-[11px] font-medium text-muted">
                      {FEATURED_CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                    <span className="truncate text-xs font-bold text-ink">
                      {item.name}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 5: Highlights */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-[24px] bg-card p-6 shadow-[0_8px_30px_-20px_rgba(15,23,42,0.14)]"
                >
                  <Icon size={22} strokeWidth={1.85} className="text-ink" aria-hidden="true" />
                  <h3 className="m-0 mt-5 text-base font-bold tracking-tight text-ink">
                    {item.title}
                  </h3>
                  <p className="m-0 mt-2 text-sm leading-relaxed text-muted">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 6: Closing CTA */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="rounded-[28px] bg-card-elevated px-6 py-10 text-center shadow-[0_14px_44px_-24px_rgba(15,23,42,0.16)] sm:px-10 sm:py-14">
            <h2 className="m-0 text-2xl font-extrabold tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-3xl">
              自分の自習室を、今すぐつくろう
            </h2>
            <p className="m-0 mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted">
              Google・メールアドレスですぐに開始できます。まずは登録なしのデモで雰囲気を確かめることもできます。
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-2.5 sm:flex-row sm:gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-hover sm:h-11 sm:w-auto"
              >
                無料ではじめる
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/demo"
                className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-canvas px-5 text-sm font-semibold text-ink transition hover:bg-card-subtle sm:h-11 sm:w-auto"
              >
                デモを体験
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 py-10">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center justify-between gap-3 px-4 text-xs text-muted sm:flex-row sm:px-6">
          <span className="font-semibold tracking-[-0.01em]">studynote v{APP_VERSION}</span>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <Link href="/demo" className="hover:text-ink hover:underline">
              デモを体験
            </Link>
            <Link href="/changelog" className="hover:text-ink hover:underline">
              更新情報
            </Link>
            <Link href="/login" className="hover:text-ink hover:underline">
              ログイン
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
