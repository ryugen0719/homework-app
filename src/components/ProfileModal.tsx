'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  AtSign,
  BadgeCheck,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  LoaderCircle,
  LogOut,
  Mail,
  Moon,
  PencilLine,
  Smartphone,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { sendPasswordReset } from '../lib/firebase-client';
import dynamic from 'next/dynamic';
import StudentAvatar, { STUDENT_COLOR_OPTIONS } from './StudentAvatar';
const ImageCropModal = dynamic(() => import('./ImageCropModal'), { ssr: false });
import { formatDuration } from '../lib/format-duration';
import { APP_VERSION } from '../lib/release-notes';
import Link from 'next/link';
import { playAppSound } from './sounds';
import { useModalBackgroundLock } from '../hooks/useModalBackgroundLock';
import type { SchoolLevel } from '../lib/subject-classifier';
import VoxelAvatarPreview from './VoxelAvatarPreview';
import LegacyAccountPicker, { type LegacyAccountOption } from './LegacyAccountPicker';
import {
  AVATAR_HAIR_COLORS,
  AVATAR_HAIR_STYLES,
  AVATAR_OUTFIT_COLORS,
  AVATAR_OUTFIT_STYLES,
  AVATAR_SKIN_TONES,
  resolveAvatarConfig,
  type VoxelAvatarConfig,
} from '../lib/avatar-config';

interface StudentProfile {
  id: string;
  name: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  avatarConfig?: VoxelAvatarConfig;
  rankingOptOut?: boolean;
  schoolLevel?: SchoolLevel;
  createdAt?: string;
}

interface ProfileModalProps {
  student: StudentProfile;
  token: string;
  initialMode?: 'profile' | 'settings';
  theme: 'light' | 'dark';
  soundMuted: boolean;
  monthRecordedDays?: number;
  monthTotalMinutes?: number;
  isLiveActive?: boolean;
  email?: string;
  provider?: string;
  loginId?: string | null;
  hasLoginPassword?: boolean;
  linkedLegacy?: boolean;
  groupName?: string;
  groupMemberCount?: number;
  groupMaxMembers?: number;
  onOpenGroupManage?: () => void;
  onLegacyMigrated?: (info?: { displayName?: string; restoredDaysCount?: number }) => Promise<void> | void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onSwitchAccount: () => void;
  onClose: () => void;
  onUpdated: (updated: Partial<StudentProfile>, message?: string) => void;
}

interface StudyQuestAccountState {
  linked: boolean;
  studyQuestUid: string | null;
  studyQuestDisplayName: string | null;
  studyQuestEmail: string | null;
  signInProvider: string | null;
  createdFromStudyNote: boolean;
  linkedAt: string | null;
  integrationEnabled: boolean;
}

const SQ_GRADE_OPTIONS = [
  '中1',
  '中2',
  '中3',
  '高1',
  '高2',
  '高3',
  '浪人',
  '大学生',
  '社会人',
  'その他',
] as const;

const SQ_CLASS_PRESETS = ['1', '2', '3', '4', '5', '6'] as const;

const SQ_VISIBILITY_OPTIONS = [
  { value: 'public', label: '公開' },
  { value: 'followers_only', label: 'フォロワーのみ' },
  { value: 'private', label: '非公開' },
] as const;

function formatJoinedDate(isoString?: string) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'long',
  }).format(date);
}

function formatLinkedDate(isoString?: string | null) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export default function ProfileModal({
  student,
  token,
  initialMode = 'profile',
  theme,
  soundMuted,
  monthRecordedDays = 0,
  monthTotalMinutes = 0,
  isLiveActive = false,
  email,
  provider,
  loginId: initialLoginId,
  hasLoginPassword: initialHasLoginPassword = false,
  linkedLegacy = false,
  groupName,
  groupMemberCount,
  groupMaxMembers = 4,
  onOpenGroupManage,
  onLegacyMigrated,
  onToggleTheme,
  onToggleSound,
  onSwitchAccount,
  onClose,
  onUpdated,
}: ProfileModalProps) {
  const [mode, setMode] = useState<'view' | 'edit' | 'migrate' | 'avatar' | 'credentials' | 'device-approve'>('view');
  const [credLoginId, setCredLoginId] = useState(initialLoginId || '');
  const [credPassword, setCredPassword] = useState('');
  const [credCurrentId, setCredCurrentId] = useState(initialLoginId || '');
  const [credHasPassword, setCredHasPassword] = useState(initialHasLoginPassword);
  const [approveCode, setApproveCode] = useState('');
  const [approvePreview, setApprovePreview] = useState<{ valid: boolean; deviceLabel?: string; expired?: boolean } | null>(null);
  const [approveDoneDevice, setApproveDoneDevice] = useState('');
  const [avatarDraft, setAvatarDraft] = useState<VoxelAvatarConfig>(() =>
    resolveAvatarConfig(student.avatarConfig, true, 0)
  );
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [displayName, setDisplayName] = useState(student.displayName || student.name);
  const [color, setColor] = useState(student.color || STUDENT_COLOR_OPTIONS[0]);
  const [avatarUrl, setAvatarUrl] = useState(student.avatarUrl || '');
  const [rankingOptOut, setRankingOptOut] = useState(Boolean(student.rankingOptOut));
  const [selectedLegacy, setSelectedLegacy] = useState<LegacyAccountOption | null>(null);
  const [legacyPassword, setLegacyPassword] = useState('');
  const [legacyAuthMethod, setLegacyAuthMethod] = useState<'password' | 'recovery'>('password');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showLegacyPassword, setShowLegacyPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [schoolLevel, setSchoolLevel] = useState<SchoolLevel>(student.schoolLevel || 'high_school');
  const [savingSchoolLevel, setSavingSchoolLevel] = useState(false);
  const [error, setError] = useState('');
  const [integrationEnabled, setIntegrationEnabled] = useState(false);
  const [newIntegrationToken, setNewIntegrationToken] = useState('');
  const [integrationCopyMessage, setIntegrationCopyMessage] = useState('');
  const [integrationBusy, setIntegrationBusy] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [pairExpiresAt, setPairExpiresAt] = useState('');
  const [pairUrl, setPairUrl] = useState('');
  const [pairCopyMessage, setPairCopyMessage] = useState('');
  const [pairBusy, setPairBusy] = useState(false);
  const [showLegacyKey, setShowLegacyKey] = useState(false);
  const [sqExpanded, setSqExpanded] = useState(false);
  const [sqAccount, setSqAccount] = useState<StudyQuestAccountState>({
    linked: false,
    studyQuestUid: null,
    studyQuestDisplayName: null,
    studyQuestEmail: null,
    signInProvider: null,
    createdFromStudyNote: false,
    linkedAt: null,
    integrationEnabled: false,
  });
  const [sqHandoffBusy, setSqHandoffBusy] = useState<'sso' | 'create' | 'link' | null>(null);
  const [sqEmailExistsError, setSqEmailExistsError] = useState(false);
  const [sqUnlinkConfirm, setSqUnlinkConfirm] = useState(false);
  const [sqUnlinkBusy, setSqUnlinkBusy] = useState(false);
  const [sqShowOtherMethods, setSqShowOtherMethods] = useState(false);
  const [sqShowCreateForm, setSqShowCreateForm] = useState(false);
  const [sqCreateDisplayName, setSqCreateDisplayName] = useState(student.displayName || student.name);
  const [sqCreateGrade, setSqCreateGrade] = useState<string>(
    student.schoolLevel === 'junior_high' ? '中1' : '高1'
  );
  const [sqCreateClassName, setSqCreateClassName] = useState('');
  const [sqCreateSchool, setSqCreateSchool] = useState('');
  const [sqCreateVisibility, setSqCreateVisibility] = useState<'public' | 'followers_only' | 'private'>('public');
  const [sqCreateInheritAvatar, setSqCreateInheritAvatar] = useState(true);
  const [sqCreateUseEmail, setSqCreateUseEmail] = useState(true);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalBackgroundLock(true);

  useEffect(() => {
    const prevActive = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const focusables = () =>
      container
        ? Array.from(
            container.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : [];
    const first = focusables()[0];
    if (first) first.focus();
    else container?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (pendingCropFile) return;
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key === 'Tab' && container) {
        const list = focusables();
        if (list.length === 0) {
          event.preventDefault();
          return;
        }
        const firstEl = list[0];
        const lastEl = list[list.length - 1];
        if (event.shiftKey && document.activeElement === firstEl) {
          event.preventDefault();
          lastEl.focus();
        } else if (!event.shiftKey && document.activeElement === lastEl) {
          event.preventDefault();
          firstEl.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevActive?.focus();
    };
  }, [onClose, pendingCropFile]);

  const refreshStudyQuestAccount = async () => {
    try {
      const response = await fetch('/api/integrations/studyquest/account', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as Partial<StudyQuestAccountState>;
      setSqAccount({
        linked: Boolean(data.linked),
        studyQuestUid: data.studyQuestUid ?? null,
        studyQuestDisplayName: data.studyQuestDisplayName ?? null,
        studyQuestEmail: data.studyQuestEmail ?? null,
        signInProvider: data.signInProvider ?? null,
        createdFromStudyNote: Boolean(data.createdFromStudyNote),
        linkedAt: data.linkedAt ?? null,
        integrationEnabled: Boolean(data.integrationEnabled),
      });
      setIntegrationEnabled(Boolean(data.integrationEnabled));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/integrations/studyquest/account', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Partial<StudyQuestAccountState> | null) => {
        if (!active || !data) return;
        setSqAccount({
          linked: Boolean(data.linked),
          studyQuestUid: data.studyQuestUid ?? null,
          studyQuestDisplayName: data.studyQuestDisplayName ?? null,
          studyQuestEmail: data.studyQuestEmail ?? null,
          signInProvider: data.signInProvider ?? null,
          createdFromStudyNote: Boolean(data.createdFromStudyNote),
          linkedAt: data.linkedAt ?? null,
          integrationEnabled: Boolean(data.integrationEnabled),
        });
        setIntegrationEnabled(Boolean(data.integrationEnabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);

  const startStudyQuestHandoff = async (
    action: 'sso' | 'create' | 'link',
    payload: Record<string, unknown>,
    openInNewTab = false
  ) => {
    setSqHandoffBusy(action);
    setError('');
    setSqEmailExistsError(false);
    try {
      const response = await fetch('/api/integrations/studyquest/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as {
        handoffUrl?: string;
        error?: string;
        code?: string;
      };
      if (!response.ok || !data.handoffUrl) {
        if (response.status === 409 && data.code === 'email_already_exists_in_studyquest') {
          setSqEmailExistsError(true);
        }
        throw new Error(data.error || 'Study Quest への移動URLを発行できませんでした');
      }
      if (openInNewTab) {
        const opened = window.open(data.handoffUrl, '_blank', 'noopener,noreferrer');
        if (!opened) {
          window.location.href = data.handoffUrl;
        }
      } else {
        window.location.href = data.handoffUrl;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '通信エラーが発生しました');
    } finally {
      setSqHandoffBusy(null);
    }
  };

  const handleUnlinkStudyQuest = async () => {
    setSqUnlinkBusy(true);
    setError('');
    try {
      const response = await fetch('/api/integrations/studyquest/account', {
        method: 'DELETE',
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'リンクを解除できませんでした');
      }
      setSqUnlinkConfirm(false);
      await refreshStudyQuestAccount();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '通信エラーが発生しました');
    } finally {
      setSqUnlinkBusy(false);
    }
  };

  const handleSubmitSqCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = sqCreateDisplayName.trim();
    if (!trimmedName) {
      setError('表示名を入力してください');
      return;
    }
    void startStudyQuestHandoff('create', {
      intent: 'create_account',
      createProfile: {
        displayName: trimmedName,
        grade: sqCreateGrade,
        ...(sqCreateClassName.trim() ? { className: sqCreateClassName.trim() } : {}),
        ...(sqCreateSchool.trim() ? { school: sqCreateSchool.trim() } : {}),
        visibility: sqCreateVisibility,
        inheritAvatar: Boolean(avatarUrl) ? sqCreateInheritAvatar : false,
        useEmail: Boolean(email) ? sqCreateUseEmail : false,
      },
    });
  };

  const updateIntegration = async (method: 'POST' | 'DELETE') => {
    setIntegrationBusy(true);
    setError('');
    try {
      const response = await fetch('/api/integrations', { method });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '連携設定を変更できませんでした');
      setIntegrationEnabled(method === 'POST');
      setNewIntegrationToken(method === 'POST' ? data.token : '');
      if (method === 'DELETE') {
        await refreshStudyQuestAccount();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '通信エラーが発生しました');
    } finally {
      setIntegrationBusy(false);
    }
  };

  const issuePairingCode = async () => {
    setPairBusy(true);
    setPairCopyMessage('');
    setError('');
    try {
      const response = await fetch('/api/integrations/studyquest/pair', {
        method: 'POST',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'ペアリングコードを発行できませんでした');
      setPairCode(String(data.code || ''));
      setPairExpiresAt(String(data.expiresAt || ''));
      setPairUrl(String(data.studyQuestPairUrl || ''));
      setIntegrationEnabled(Boolean(data.integrationEnabled ?? true));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '通信エラーが発生しました');
    } finally {
      setPairBusy(false);
    }
  };

  const copyPairCode = async () => {
    if (!pairCode) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(pairCode);
      setPairCopyMessage('6桁コードをコピーしました');
    } catch {
      setPairCopyMessage('上の6桁コードをStudy Questで入力してください');
    }
  };

  const copyIntegrationToken = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(newIntegrationToken);
      setIntegrationCopyMessage('連携キーをコピーしました');
    } catch {
      const input = document.getElementById('integration-token') as HTMLInputElement | null;
      input?.focus();
      input?.select();
      setIntegrationCopyMessage('キーを選択しました。コピー操作をしてください（Windows: Ctrl+C / スマートフォン: 長押し）');
    }
  };

  const joinedLabel = formatJoinedDate(student.createdAt);

  const uploadProcessedAvatar = async (processedFile: File) => {
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', processedFile);
      formData.append('studentId', student.id);

      const res = await fetch('/api/avatar/upload', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '画像のアップロードに失敗しました');
        return;
      }
      setAvatarUrl(json.avatarUrl);
      playAppSound('heart');
      onUpdated({ avatarUrl: json.avatarUrl }, 'アイコン画像を更新しました');
    } catch {
      setError('通信エラーが発生しました。もう一度お試しください。');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('JPG・PNG・WebP・GIF形式の画像を選択してください');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('画像サイズは15MB以下にしてください');
      return;
    }
    setError('');
    setPendingCropFile(file);
  };

  const handleToggleSchoolLevel = async (nextLevel: SchoolLevel) => {
    if (savingSchoolLevel || nextLevel === schoolLevel) return;
    const prev = schoolLevel;
    setSchoolLevel(nextLevel);
    setSavingSchoolLevel(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentId: student.id,
          schoolLevel: nextLevel,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSchoolLevel(prev);
        setError(json.error || '学校区分を変更できませんでした');
        return;
      }
      playAppSound('heart');
      onUpdated(
        { schoolLevel: nextLevel },
        nextLevel === 'junior_high'
          ? '中学モード（主要5教科＋実技・課題）に切り替えました'
          : '高校モード（22科目対応）に切り替えました'
      );
    } catch {
      setSchoolLevel(prev);
      setError('通信エラーが発生しました');
    } finally {
      setSavingSchoolLevel(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDisplay = displayName.trim() || student.name;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentId: student.id,
          displayName: trimmedDisplay,
          color,
          icon: student.icon || 'book',
          avatarUrl,
          rankingOptOut,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'プロフィールの保存に失敗しました');
        return;
      }
      playAppSound('heart');
      onUpdated({
        displayName: trimmedDisplay,
        color,
        avatarUrl,
        rankingOptOut,
      });
      setMode('view');
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSaving(false);
    }
  };

  const resetEditDraft = () => {
    setDisplayName(student.displayName || student.name);
    setColor(student.color || STUDENT_COLOR_OPTIONS[0]);
    setAvatarUrl(student.avatarUrl || '');
    setAvatarDraft(resolveAvatarConfig(student.avatarConfig, true, 0));
    setRankingOptOut(Boolean(student.rankingOptOut));
    setSelectedLegacy(null);
    setLegacyPassword('');
    setLegacyAuthMethod('password');
    setRecoveryCode('');
    setShowLegacyPassword(false);
    setError('');
    setMode('view');
  };

  const handleSaveAvatar = async () => {
    setSavingAvatar(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentId: student.id,
          avatarConfig: avatarDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'キャラクター設定の保存に失敗しました');
        return;
      }
      playAppSound('heart');
      onUpdated({ avatarConfig: avatarDraft }, '自習室キャラクターを更新しました');
      setMode('view');
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleResetAvatarDefault = async () => {
    setSavingAvatar(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentId: student.id,
          avatarConfig: null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '初期化に失敗しました');
        return;
      }
      playAppSound('unclasp');
      setAvatarDraft(resolveAvatarConfig(undefined, true, 0));
      onUpdated({ avatarConfig: undefined }, 'キャラクターを初期設定に戻しました');
      setMode('view');
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleMigrateLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLegacy) {
      setError('引き継ぐアカウントを選択してください');
      return;
    }
    if (legacyAuthMethod === 'recovery') {
      if (recoveryCode.replace(/[\s-]+/g, '').length < 8) {
        setError('8桁の引き継ぎコードを入力してください');
        return;
      }
    } else if (!legacyPassword.trim()) {
      setError('以前のパスワードを入力してください');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload =
        legacyAuthMethod === 'recovery'
          ? { legacyStudentId: selectedLegacy.id, recoveryCode: recoveryCode.trim() }
          : { legacyStudentId: selectedLegacy.id, legacyPassword: legacyPassword.trim() };
      const res = await fetch('/api/auth/migrate-legacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        displayName?: string;
        restoredDaysCount?: number;
      };
      if (!res.ok) {
        setError(json.error || '引き継ぎに失敗しました');
        return;
      }
      playAppSound('heart');
      await onLegacyMigrated?.({
        displayName: json.displayName,
        restoredDaysCount: json.restoredDaysCount,
      });
      onClose();
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!email || sendingReset) return;
    setSendingReset(true);
    setError('');
    try {
      await sendPasswordReset(email);
      setResetSent(true);
    } catch {
      setError('再設定メールを送信できませんでした');
    } finally {
      setSendingReset(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/auth/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set',
          loginId: credLoginId.trim(),
          password: credPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        loginId?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'ID・パスワード設定を保存できませんでした');
        return;
      }
      setCredCurrentId(data.loginId || credLoginId.trim().toLowerCase());
      setCredHasPassword(true);
      setCredPassword('');
      playAppSound('heart');
      onUpdated({}, 'ID・パスワードログインを設定しました');
      setMode('view');
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSaving(false);
    }
  };

  const handleDisableCredentials = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/auth/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disable' }),
      });
      if (!res.ok) {
        setError('解除に失敗しました');
        return;
      }
      setCredCurrentId('');
      setCredLoginId('');
      setCredPassword('');
      setCredHasPassword(false);
      onUpdated({}, 'ID・パスワードログインを解除しました');
      setMode('view');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckApproveCode = async (nextCode: string) => {
    setApproveCode(nextCode);
    setApproveDoneDevice('');
    setError('');
    if (nextCode.length < 6) {
      setApprovePreview(null);
      return;
    }
    try {
      const res = await fetch(`/api/auth/device-login?code=${encodeURIComponent(nextCode)}`, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({ valid: false }))) as {
        valid: boolean;
        deviceLabel?: string;
        expired?: boolean;
      };
      setApprovePreview(data);
    } catch {
      setApprovePreview({ valid: false });
    }
  };

  const handleApproveDevice = async () => {
    if (approveCode.length !== 6) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/auth/device-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', code: approveCode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        deviceLabel?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || '承認できませんでした');
        return;
      }
      playAppSound('heart');
      setApproveDoneDevice(data.deviceLabel || '別の端末');
      setApproveCode('');
      setApprovePreview(null);
    } finally {
      setSaving(false);
    }
  };

  const subViewTitle =
    mode === 'edit'
      ? 'プロフィールを編集'
      : mode === 'avatar'
        ? '自習室キャラクター'
        : mode === 'migrate'
          ? '以前のアカウントを引き継ぐ'
          : mode === 'credentials'
            ? 'ID・パスワードログイン'
            : mode === 'device-approve'
              ? '別端末のログインを承認'
              : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm overscroll-contain touch-none animate-in fade-in"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-[460px] max-h-[90vh] overflow-y-auto overscroll-contain touch-auto rounded-[28px] border border-line bg-card-elevated shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />

        {mode === 'view' ? (
          <>
            {/* コンパクトなカバーバナー（閉じるボタンのみ配置し情報密度を最適化） */}
            <div className="p-2.5 pb-0">
              <div
                className="relative h-24 sm:h-28 w-full rounded-[20px] overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${color}dd 0%, ${color}99 55%, ${color}55 100%)`,
                }}
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(ellipse 80% 65% at 22% 18%, rgba(255,255,255,0.32) 0%, transparent 65%), linear-gradient(180deg, rgba(11,18,32,0.04) 0%, rgba(11,18,32,0.16) 100%)',
                  }}
                />
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute top-2.5 right-2.5 size-8 rounded-full bg-white/90 text-[#0B1220] hover:bg-white shadow-sm backdrop-blur-sm grid place-items-center transition-all active:scale-95 cursor-pointer"
                  aria-label="閉じる"
                  title="閉じる"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* 中央オーバーラップアバター */}
            <div className="relative z-10 -mt-11 flex justify-center">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || saving}
                  className="group relative block rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait"
                  aria-label="アイコン画像を変更"
                  title="タップしてアイコン画像を変更"
                >
                  <StudentAvatar
                    avatarUrl={avatarUrl}
                    icon={student.icon}
                    color={color}
                    name={displayName}
                    size="xl"
                    shape="circle"
                    className="!ring-[4px] !ring-card-elevated shadow-md"
                  />
                  <span className="absolute inset-0 rounded-full bg-black/0 group-hover:bg-black/35 transition-colors grid place-items-center">
                    <Camera
                      size={18}
                      className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow"
                    />
                  </span>
                  {uploading && (
                    <span className="absolute inset-0 rounded-full bg-black/60 grid place-items-center text-white">
                      <LoaderCircle size={20} className="animate-spin" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || saving}
                  className="absolute -bottom-0.5 -right-0.5 size-7 rounded-full bg-card-elevated border border-line text-ink hover:text-primary hover:border-primary/50 shadow-sm grid place-items-center transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  aria-label="アイコン画像をアップロード"
                  title="アイコン画像を変更"
                >
                  <Camera size={12} />
                </button>
              </div>
            </div>
          </>
        ) : (
          /* サブ画面用コンパクト固定ヘッダー（バナー分を省き1画面に収めやすくする） */
          <div className="sticky top-0 z-20 flex items-center justify-between gap-2 px-4 py-3 border-b border-line/70 bg-card-elevated/95 backdrop-blur-sm">
            <button
              type="button"
              onClick={resetEditDraft}
              disabled={saving || uploading || savingAvatar}
              className="size-8 rounded-full bg-card-subtle hover:bg-line/60 text-ink grid place-items-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              aria-label="戻る"
              title="戻る"
            >
              <ArrowLeft size={16} />
            </button>
            <h3 id="profile-modal-title" className="m-0 text-sm sm:text-base font-extrabold text-ink truncate">
              {subViewTitle}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="size-8 rounded-full bg-card-subtle hover:bg-line/60 text-ink grid place-items-center transition-colors cursor-pointer shrink-0"
              aria-label="閉じる"
              title="閉じる"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {mode === 'view' ? (
          /* プロフィール表示モード（グループ化リストで見通しよく整理） */
          <div className="px-4 sm:px-5 pt-2.5 pb-5 space-y-4">
            {/* プロフィール見出し */}
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5">
                <h3
                  id="profile-modal-title"
                  className="m-0 text-lg sm:text-xl font-extrabold tracking-tight text-ink truncate max-w-[260px]"
                >
                  {displayName}
                </h3>
                <BadgeCheck size={17} className="text-primary shrink-0" aria-hidden="true" />
              </div>
              <p className="m-0 mt-0.5 text-[11px] font-medium text-muted">
                @{student.name}
                {joinedLabel && (
                  <>
                    <span className="mx-1.5 opacity-60">·</span>
                    <span>{joinedLabel}に登録</span>
                  </>
                )}
              </p>

              {/* 今月のサマリー（コンパクト3列） */}
              <div className="mt-3 grid grid-cols-3 divide-x divide-line/60 rounded-2xl bg-card-subtle/50 border border-line/60 py-2">
                <div className="px-2">
                  <p className="m-0 text-[10px] font-semibold text-muted">今月の学習</p>
                  <p className="m-0 mt-0.5 text-xs sm:text-sm font-extrabold font-numbers text-ink">
                    {monthRecordedDays > 0 ? formatDuration(monthTotalMinutes) : '0分'}
                  </p>
                </div>
                <div className="px-2">
                  <p className="m-0 text-[10px] font-semibold text-muted">記録日数</p>
                  <p className="m-0 mt-0.5 text-xs sm:text-sm font-extrabold font-numbers text-ink">
                    {monthRecordedDays}日
                  </p>
                </div>
                <div className="px-2">
                  <p className="m-0 text-[10px] font-semibold text-muted">レース</p>
                  <p className={`m-0 mt-0.5 text-xs sm:text-sm font-extrabold ${rankingOptOut ? 'text-muted' : 'text-primary'}`}>
                    {rankingOptOut ? '非表示' : '参加中'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('edit');
                }}
                className="mt-3 inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-ink text-card dark:bg-white dark:text-[#0B1220] text-xs font-bold hover:opacity-90 active:scale-95 transition-all shadow-subtle cursor-pointer"
              >
                <PencilLine size={13} />
                <span>プロフィールを編集</span>
              </button>
            </div>

            {error && (
              <div className="space-y-2 rounded-xl border border-danger/20 bg-danger/10 px-3 py-2 text-center">
                <p className="m-0 text-xs font-semibold text-danger">{error}</p>
                {sqEmailExistsError && (
                  <button
                    type="button"
                    disabled={sqHandoffBusy !== null}
                    onClick={() =>
                      void startStudyQuestHandoff('link', { intent: 'link_existing' })
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition hover:bg-primary-hover cursor-pointer disabled:opacity-50"
                  >
                    {sqHandoffBusy === 'link' && <LoaderCircle size={13} className="animate-spin" />}
                    既存の Study Quest アカウントとリンクする
                  </button>
                )}
              </div>
            )}

            {/* グループ1：学習設定（自習室キャラ・レース設定は自習室画面内へ移動） */}
            <div className="space-y-1.5">
              <p className="m-0 px-1.5 text-[11px] font-bold tracking-wide text-muted">
                {initialMode === 'settings' ? '設定' : '学習・表示'}
              </p>
              <div className="rounded-2xl bg-card-subtle/45 border border-line/60 divide-y divide-line/60 overflow-hidden">
                {/* 学校区分（中学 / 高校） */}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-primary shrink-0">
                      <BookOpen size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold text-ink">学校区分（科目数）</p>
                      <p className="m-0 text-[11px] text-muted truncate">
                        {schoolLevel === 'junior_high' ? '中学（主要5教科＋実技）' : '高校（22科目＋カスタム）'}
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex p-0.5 rounded-full bg-card border border-line shrink-0">
                    <button
                      type="button"
                      disabled={savingSchoolLevel}
                      onClick={() => void handleToggleSchoolLevel('junior_high')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        schoolLevel === 'junior_high' ? 'bg-primary text-white shadow-subtle' : 'text-muted hover:text-ink'
                      }`}
                    >
                      中学
                    </button>
                    <button
                      type="button"
                      disabled={savingSchoolLevel}
                      onClick={() => void handleToggleSchoolLevel('high_school')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        schoolLevel === 'high_school' ? 'bg-primary text-white shadow-subtle' : 'text-muted hover:text-ink'
                      }`}
                    >
                      高校
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* グループ2：表示・サウンド */}
            <div className="space-y-1.5">
              <p className="m-0 px-1.5 text-[11px] font-bold tracking-wide text-muted">
                表示・サウンド
              </p>
              <div className="rounded-2xl bg-card-subtle/45 border border-line/60 divide-y divide-line/60 overflow-hidden">
                {/* 外観テーマ（ライト / ダーク セグメント切替） */}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-ink shrink-0">
                      {theme === 'dark' ? <Moon size={15} /> : <Sun size={15} />}
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold text-ink">外観テーマ</p>
                      <p className="m-0 text-[11px] text-muted">
                        {theme === 'dark' ? 'ダークモード' : 'ライトモード'}
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex p-0.5 rounded-full bg-card border border-line shrink-0">
                    <button
                      type="button"
                      onClick={() => { if (theme !== 'light') onToggleTheme(); }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                        theme === 'light' ? 'bg-primary text-white shadow-subtle' : 'text-muted hover:text-ink'
                      }`}
                    >
                      <Sun size={11} />
                      <span>ライト</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (theme !== 'dark') onToggleTheme(); }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                        theme === 'dark' ? 'bg-primary text-white shadow-subtle' : 'text-muted hover:text-ink'
                      }`}
                    >
                      <Moon size={11} />
                      <span>ダーク</span>
                    </button>
                  </div>
                </div>

                {/* 効果音 */}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-ink shrink-0">
                      {soundMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold text-ink">効果音</p>
                      <p className="m-0 text-[11px] text-muted">
                        {soundMuted ? 'ミュート中' : 'タップ音・達成音を再生'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!soundMuted}
                    onClick={onToggleSound}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      !soundMuted ? 'bg-primary' : 'bg-line-strong'
                    }`}
                    aria-label="効果音のオンオフを切り替え"
                  >
                    <span
                      className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform ${
                        !soundMuted ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* グループ3：連携・アカウント */}
            <div className="space-y-1.5">
              <p className="m-0 px-1.5 text-[11px] font-bold tracking-wide text-muted">
                連携・アカウント
              </p>
              <div className="rounded-2xl bg-card-subtle/45 border border-line/60 divide-y divide-line/60 overflow-hidden">
                {/* Study Quest 双方向連携（折りたたみで省スペース化） */}
                <div>
                  <button
                    type="button"
                    aria-expanded={sqExpanded || Boolean(pairCode) || Boolean(newIntegrationToken)}
                    onClick={() => setSqExpanded((v) => !v)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-primary shrink-0">
                        <Link2 size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">Study Quest 連携</p>
                        <p className="m-0 text-[11px] text-muted truncate">
                          学習記録を双方向同期
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          sqAccount.linked
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : integrationEnabled
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-card border border-line text-muted'
                        }`}
                      >
                        {sqAccount.linked ? 'リンク中' : integrationEnabled ? 'キー有効' : '未連携'}
                      </span>
                      <ChevronRight
                        size={15}
                        className={`text-muted transition-transform ${
                          sqExpanded || pairCode || newIntegrationToken ? 'rotate-90' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {(sqExpanded || pairCode || newIntegrationToken) && (
                    <div className="px-3.5 pb-3 pt-1 space-y-2.5 bg-card/40">
                      {sqAccount.linked ? (
                        <div className="space-y-2.5 rounded-xl bg-card border border-line p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="m-0 truncate text-xs font-bold text-ink">
                                {sqAccount.studyQuestDisplayName || 'Study Quest アカウント'}
                              </p>
                              {sqAccount.studyQuestEmail && (
                                <p className="m-0 truncate text-[10px] text-muted">
                                  {sqAccount.studyQuestEmail}
                                </p>
                              )}
                              {formatLinkedDate(sqAccount.linkedAt) && (
                                <p className="m-0 mt-0.5 text-[10px] text-muted font-numbers">
                                  連携日: {formatLinkedDate(sqAccount.linkedAt)}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              学習記録の双方向同期 ON
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={sqHandoffBusy !== null || sqUnlinkBusy}
                            onClick={() =>
                              void startStudyQuestHandoff('sso', { intent: 'sso_login' }, true)
                            }
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition hover:bg-primary-hover cursor-pointer disabled:opacity-50"
                          >
                            {sqHandoffBusy === 'sso' && <LoaderCircle size={13} className="animate-spin" />}
                            Study Quest を開く（自動ログイン）
                          </button>

                          {!sqUnlinkConfirm ? (
                            <button
                              type="button"
                              disabled={sqUnlinkBusy || sqHandoffBusy !== null}
                              onClick={() => setSqUnlinkConfirm(true)}
                              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              リンクを解除
                            </button>
                          ) : (
                            <div className="space-y-2 rounded-lg bg-rose-500/8 border border-rose-500/20 p-2.5">
                              <p className="m-0 text-[11px] text-ink">
                                Study Quest とのアカウント連携を解除しますか？
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={sqUnlinkBusy}
                                  onClick={() => void handleUnlinkStudyQuest()}
                                  className="px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                >
                                  {sqUnlinkBusy ? '解除中…' : '解除する'}
                                </button>
                                <button
                                  type="button"
                                  disabled={sqUnlinkBusy}
                                  onClick={() => setSqUnlinkConfirm(false)}
                                  className="px-3 py-1 rounded-full bg-card border border-line text-[11px] font-bold text-muted hover:text-ink cursor-pointer"
                                >
                                  キャンセル
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <button
                            type="button"
                            disabled={sqHandoffBusy !== null}
                            onClick={() => {
                              setError('');
                              if (!sqShowCreateForm) {
                                setSqCreateDisplayName(student.displayName || student.name);
                                setSqCreateGrade(student.schoolLevel === 'junior_high' ? '中1' : '高1');
                              }
                              setSqShowCreateForm((v) => !v);
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition hover:bg-primary-hover cursor-pointer disabled:opacity-50"
                          >
                            リンク済みの Study Quest アカウントを作成
                          </button>

                          {sqShowCreateForm && (
                            <form
                              onSubmit={handleSubmitSqCreate}
                              className="space-y-2.5 rounded-xl bg-card border border-line p-3"
                            >
                              <div>
                                <label
                                  htmlFor="sq-create-name"
                                  className="mb-1 block text-[11px] font-bold text-muted"
                                >
                                  表示名
                                </label>
                                <input
                                  id="sq-create-name"
                                  type="text"
                                  maxLength={30}
                                  value={sqCreateDisplayName}
                                  onChange={(e) => setSqCreateDisplayName(e.target.value)}
                                  className="w-full rounded-lg border border-line bg-card-subtle/40 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
                                  required
                                />
                              </div>

                              <div>
                                <p className="m-0 mb-1 text-[11px] font-bold text-muted">学年</p>
                                <div className="flex flex-wrap gap-1">
                                  {SQ_GRADE_OPTIONS.map((g) => (
                                    <button
                                      key={g}
                                      type="button"
                                      onClick={() => setSqCreateGrade(g)}
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                                        sqCreateGrade === g
                                          ? 'bg-primary text-white'
                                          : 'bg-card-subtle border border-line text-muted hover:text-ink'
                                      }`}
                                    >
                                      {g}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor="sq-create-class"
                                  className="mb-1 block text-[11px] font-bold text-muted"
                                >
                                  クラス（任意）
                                </label>
                                <div className="mb-1 flex flex-wrap gap-1">
                                  {SQ_CLASS_PRESETS.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      onClick={() => setSqCreateClassName(`${c}組`)}
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                                        sqCreateClassName === `${c}組`
                                          ? 'bg-primary text-white'
                                          : 'bg-card-subtle border border-line text-muted hover:text-ink'
                                      }`}
                                    >
                                      {c}組
                                    </button>
                                  ))}
                                </div>
                                <input
                                  id="sq-create-class"
                                  type="text"
                                  maxLength={20}
                                  value={sqCreateClassName}
                                  onChange={(e) => setSqCreateClassName(e.target.value)}
                                  placeholder="例: 2組 / A組"
                                  className="w-full rounded-lg border border-line bg-card-subtle/40 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor="sq-create-school"
                                  className="mb-1 block text-[11px] font-bold text-muted"
                                >
                                  学校名（任意）
                                </label>
                                <input
                                  id="sq-create-school"
                                  type="text"
                                  maxLength={40}
                                  value={sqCreateSchool}
                                  onChange={(e) => setSqCreateSchool(e.target.value)}
                                  placeholder="学校名"
                                  className="w-full rounded-lg border border-line bg-card-subtle/40 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-primary"
                                />
                              </div>

                              <div>
                                <p className="m-0 mb-1 text-[11px] font-bold text-muted">公開範囲</p>
                                <div className="grid grid-cols-3 gap-1">
                                  {SQ_VISIBILITY_OPTIONS.map((opt) => (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => setSqCreateVisibility(opt.value)}
                                      className={`rounded-lg py-1 text-[10px] font-bold transition cursor-pointer ${
                                        sqCreateVisibility === opt.value
                                          ? 'bg-primary text-white'
                                          : 'bg-card-subtle border border-line text-muted hover:text-ink'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="space-y-1">
                                {Boolean(avatarUrl) && (
                                  <label className="flex items-center gap-2 text-[11px] text-ink cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={sqCreateInheritAvatar}
                                      onChange={(e) => setSqCreateInheritAvatar(e.target.checked)}
                                      className="rounded border-line accent-primary"
                                    />
                                    <span>現在のアイコン画像を引き継ぐ</span>
                                  </label>
                                )}
                                {Boolean(email) && (
                                  <label className="flex items-center gap-2 text-[11px] text-ink cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={sqCreateUseEmail}
                                      onChange={(e) => setSqCreateUseEmail(e.target.checked)}
                                      className="rounded border-line accent-primary"
                                    />
                                    <span className="truncate">メールアドレスを引き継ぐ</span>
                                  </label>
                                )}
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={sqHandoffBusy !== null}
                                  onClick={() => setSqShowCreateForm(false)}
                                  className="px-3 py-1 rounded-full bg-card-subtle border border-line text-[11px] font-bold text-muted hover:text-ink cursor-pointer"
                                >
                                  キャンセル
                                </button>
                                <button
                                  type="submit"
                                  disabled={sqHandoffBusy !== null || !sqCreateDisplayName.trim()}
                                  className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full bg-primary text-white text-[11px] font-bold hover:bg-primary-hover cursor-pointer disabled:opacity-50"
                                >
                                  {sqHandoffBusy === 'create' && (
                                    <LoaderCircle size={12} className="animate-spin" />
                                  )}
                                  作成して連携
                                </button>
                              </div>
                            </form>
                          )}

                          <button
                            type="button"
                            disabled={sqHandoffBusy !== null}
                            onClick={() =>
                              void startStudyQuestHandoff('link', { intent: 'link_existing' })
                            }
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-card border border-line px-3 py-2 text-xs font-bold text-ink transition hover:bg-card-subtle cursor-pointer disabled:opacity-50"
                          >
                            {sqHandoffBusy === 'link' && <LoaderCircle size={13} className="animate-spin" />}
                            既存の Study Quest アカウントとリンク
                          </button>
                        </div>
                      )}

                      {/* Compact disclosure for legacy pairing code & integration key */}
                      <div className="pt-1 border-t border-line/60">
                        <button
                          type="button"
                          aria-expanded={sqShowOtherMethods || Boolean(pairCode) || Boolean(newIntegrationToken)}
                          onClick={() => setSqShowOtherMethods((v) => !v)}
                          className="flex w-full items-center justify-between py-1 text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
                        >
                          <span>その他の連携方法（6桁コード・連携キー）</span>
                          <ChevronRight
                            size={13}
                            className={`transition-transform ${
                              sqShowOtherMethods || pairCode || newIntegrationToken ? 'rotate-90' : ''
                            }`}
                          />
                        </button>

                        {(sqShowOtherMethods || pairCode || newIntegrationToken) && (
                          <div className="mt-2 space-y-2.5">
                            {pairCode ? (
                              <div className="space-y-2 rounded-xl bg-card border border-line p-2.5">
                                <p className="m-0 text-[11px] font-semibold text-muted">
                                  6桁ペアリングコード（5分間有効）
                                </p>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xl font-extrabold font-numbers tracking-[0.22em] text-ink select-all">
                                    {pairCode}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void copyPairCode()}
                                    className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-card-subtle border border-line text-ink cursor-pointer"
                                  >
                                    コピー
                                  </button>
                                </div>
                                {pairExpiresAt && (
                                  <p className="m-0 text-[10px] text-muted font-numbers">
                                    有効期限:{' '}
                                    {new Intl.DateTimeFormat('ja-JP', {
                                      timeZone: 'Asia/Tokyo',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      hour12: false,
                                    }).format(new Date(pairExpiresAt))}
                                    まで
                                  </p>
                                )}
                                {pairUrl && (
                                  <a
                                    href={pairUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex w-full items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover transition-colors"
                                  >
                                    Study Quest を開いて自動接続
                                  </a>
                                )}
                                {pairCopyMessage && (
                                  <p role="status" className="m-0 text-[11px] text-muted">
                                    {pairCopyMessage}
                                  </p>
                                )}
                                <button
                                  type="button"
                                  disabled={pairBusy}
                                  onClick={() => void issuePairingCode()}
                                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  {pairBusy ? '再発行中…' : 'コードを再発行'}
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={pairBusy}
                                  onClick={() => void issuePairingCode()}
                                  className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-card border border-line text-ink hover:bg-card-subtle transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {pairBusy ? '発行中…' : '6桁コードを発行'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowLegacyKey((v) => !v)}
                                  className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-card border border-line text-muted hover:text-ink cursor-pointer"
                                >
                                  {showLegacyKey ? '連携キーを閉じる' : '連携キー管理'}
                                </button>
                              </div>
                            )}

                            {integrationEnabled && !pairCode && (
                              <p className="m-0 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                                連携キーは有効です。無効にすると外部アプリから同期できなくなります。
                              </p>
                            )}

                            {(showLegacyKey || newIntegrationToken) && (
                              <div className="space-y-2 pt-2 border-t border-line/60">
                                {newIntegrationToken ? (
                                  <div className="space-y-2">
                                    <p className="m-0 text-[11px] text-amber-700 dark:text-amber-300">
                                      このキーは今だけ表示されます。連携先のサーバーで安全に保管してください。
                                    </p>
                                    <input
                                      id="integration-token"
                                      aria-label="連携キー"
                                      readOnly
                                      value={newIntegrationToken}
                                      onFocus={(event) => event.currentTarget.select()}
                                      className="block w-full rounded-lg bg-card p-2 text-xs text-ink border border-line select-all"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void copyIntegrationToken()}
                                      className="px-3 py-1.5 rounded-full text-xs font-bold bg-card border border-line text-ink cursor-pointer"
                                    >
                                      キーをコピー
                                    </button>
                                    {integrationCopyMessage && (
                                      <p role="status" className="m-0 text-[11px] text-muted">
                                        {integrationCopyMessage}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={integrationBusy}
                                    onClick={() => void updateIntegration(integrationEnabled ? 'DELETE' : 'POST')}
                                    className="px-3 py-1.5 rounded-full text-xs font-bold bg-card border border-line hover:border-primary/50 text-ink cursor-pointer disabled:opacity-50"
                                  >
                                    {integrationBusy
                                      ? '処理中…'
                                      : integrationEnabled
                                        ? '連携キーを無効にする'
                                        : '連携キーを発行する'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 自習室・友達招待管理 */}
                {onOpenGroupManage && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGroupManage();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-primary shrink-0">
                        <Users size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">自習室・友達招待</p>
                        <p className="m-0 text-[11px] text-muted truncate">
                          {groupName
                            ? `${groupName}${groupMemberCount ? `（${groupMemberCount}/${groupMaxMembers}人）` : ''}`
                            : '招待URLの発行・メンバー管理'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted shrink-0" />
                  </button>
                )}

                {/* ID・パスワードログイン設定 */}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setCredLoginId(credCurrentId);
                    setCredPassword('');
                    setMode('credentials');
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-primary shrink-0">
                      <AtSign size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold text-ink">ID・パスワードログイン</p>
                      <p className="m-0 text-[11px] text-muted truncate">
                        {credCurrentId && credHasPassword
                          ? `設定済み（@${credCurrentId}）`
                          : 'Google未ログインの端末用に設定'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-muted shrink-0" />
                </button>

                {/* 別端末のログイン承認 */}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setApproveCode('');
                    setApprovePreview(null);
                    setApproveDoneDevice('');
                    setMode('device-approve');
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-primary shrink-0">
                      <Smartphone size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold text-ink">別端末のログインを承認</p>
                      <p className="m-0 text-[11px] text-muted truncate">
                        6桁のワンタイムコードを入力して許可
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-muted shrink-0" />
                </button>

                {/* ログインアカウント情報 */}
                {email && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-ink shrink-0">
                        <Mail size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">ログインアカウント</p>
                        <p className="m-0 text-[11px] text-muted truncate">{email}</p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-card border border-line px-2 py-0.5 text-[10px] font-semibold text-muted">
                      {provider === 'google.com'
                        ? 'Google'
                        : provider === 'studyquest'
                          ? 'Study Quest'
                          : 'メール'}
                    </span>
                  </div>
                )}

                {/* パスワード再設定メール（メールログインユーザーのみ） */}
                {provider === 'password' && email && (
                  <button
                    type="button"
                    disabled={sendingReset || resetSent}
                    onClick={() => void handleSendPasswordReset()}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-ink shrink-0">
                        <KeyRound size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">パスワード再設定</p>
                        <p className="m-0 text-[11px] text-muted">
                          {resetSent ? '再設定メールを送信しました' : '登録メールに再設定リンクを送る'}
                        </p>
                      </div>
                    </div>
                    {sendingReset ? (
                      <LoaderCircle size={14} className="animate-spin text-muted shrink-0" />
                    ) : resetSent ? (
                      <Check size={14} className="text-emerald-600 shrink-0" />
                    ) : (
                      <ChevronRight size={15} className="text-muted shrink-0" />
                    )}
                  </button>
                )}

                {/* 旧アカウント引き継ぎ（未連携のみ） */}
                {!linkedLegacy && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setSelectedLegacy(null);
                      setLegacyPassword('');
                      setLegacyAuthMethod('password');
                      setRecoveryCode('');
                      setShowLegacyPassword(false);
                      setMode('migrate');
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-ink shrink-0">
                        <ArrowLeftRight size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">以前のアカウントを引き継ぐ</p>
                        <p className="m-0 text-[11px] text-muted truncate">
                          旧ログインの名前・パスワードでデータ連携
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted shrink-0" />
                  </button>
                )}

                {/* ログアウト */}
                  <button
                    type="button"
                    disabled={isLiveActive}
                    onClick={onSwitchAccount}
                    title={isLiveActive ? 'タイマー計測中はログアウトできません' : 'ログアウト'}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-rose-500/8 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-rose-600 shrink-0">
                        <LogOut size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-rose-600">ログアウト</p>
                        <p className="m-0 text-[11px] text-muted truncate">
                          {isLiveActive
                            ? '計測終了後にログアウトできます'
                            : '別のアカウントでログインし直す'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted shrink-0" />
                  </button>

                  <Link
                    href="/changelog"
                    onClick={onClose}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-card-subtle/90 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-xl bg-card border border-line grid place-items-center text-muted shrink-0">
                        <BookOpen size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">バージョン・更新情報</p>
                        <p className="m-0 text-[11px] text-muted font-mono">
                          v{APP_VERSION}（正式リリース）
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted shrink-0" />
                  </Link>
              </div>
            </div>
          </div>
        ) : mode === 'avatar' ? (
          /* 自習室キャラクターカスタマイズモード */
          <div className="px-4 sm:px-5 pt-2 pb-5 space-y-3.5">
            <div className="sticky top-[56px] z-10 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-2 pb-3 bg-card-elevated/95 backdrop-blur-md">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-card-subtle/75 py-3">
                <VoxelAvatarPreview config={avatarDraft} size={108} />
                <p className="m-0 mt-1 text-[11px] font-medium text-muted">
                  保存すると3D自習室の自分の姿にすぐ反映されます
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* 髪型 */}
              <div>
                <p className="m-0 text-[11px] font-bold text-muted mb-1.5">髪型</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {AVATAR_HAIR_STYLES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAvatarDraft((prev) => ({ ...prev, hairStyle: opt.value }))}
                      className={`py-2 px-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer truncate ${
                        avatarDraft.hairStyle === opt.value
                          ? 'bg-primary text-white shadow-subtle'
                          : 'bg-card-subtle text-ink hover:bg-line/45'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 髪色 */}
              <div>
                <p className="m-0 text-[11px] font-bold text-muted mb-1.5">髪の色</p>
                <div className="flex flex-wrap items-center gap-2">
                  {AVATAR_HAIR_COLORS.map((c) => {
                    const active = avatarDraft.hairColor.toUpperCase() === c.hex.toUpperCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        aria-label={`髪の色: ${c.label}`}
                        onClick={() => setAvatarDraft((prev) => ({ ...prev, hairColor: c.hex }))}
                        className={`size-8 rounded-full transition-transform cursor-pointer grid place-items-center ${
                          active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        {active && <Check size={14} className="text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 服装 */}
              <div>
                <p className="m-0 text-[11px] font-bold text-muted mb-1.5">服装</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {AVATAR_OUTFIT_STYLES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAvatarDraft((prev) => ({ ...prev, outfitStyle: opt.value }))}
                      className={`py-2 px-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer truncate ${
                        avatarDraft.outfitStyle === opt.value
                          ? 'bg-primary text-white shadow-subtle'
                          : 'bg-card-subtle text-ink hover:bg-line/45'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 服の色 */}
              <div>
                <p className="m-0 text-[11px] font-bold text-muted mb-1.5">服の色</p>
                <div className="flex flex-wrap items-center gap-2">
                  {AVATAR_OUTFIT_COLORS.map((c) => {
                    const active = avatarDraft.outfitColor.toUpperCase() === c.hex.toUpperCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        aria-label={`服の色: ${c.label}`}
                        onClick={() => setAvatarDraft((prev) => ({ ...prev, outfitColor: c.hex }))}
                        className={`size-8 rounded-full transition-transform cursor-pointer grid place-items-center ${
                          active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        {active && <Check size={14} className="text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 肌の色 & メガネ */}
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <div>
                  <p className="m-0 text-[11px] font-bold text-muted mb-1.5">肌の色</p>
                  <div className="flex items-center gap-2">
                    {AVATAR_SKIN_TONES.map((t) => {
                      const active = avatarDraft.skinTone === t.value;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          aria-label={`肌の色: ${t.label}`}
                          onClick={() => setAvatarDraft((prev) => ({ ...prev, skinTone: t.value }))}
                          className={`size-8 rounded-full transition-transform cursor-pointer grid place-items-center ${
                            active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                          }`}
                          style={{ backgroundColor: t.hex }}
                        >
                          {active && <Check size={14} className="text-slate-800" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-right">
                  <p className="m-0 text-[11px] font-bold text-muted mb-1.5">メガネ</p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={avatarDraft.glasses}
                    onClick={() => setAvatarDraft((prev) => ({ ...prev, glasses: !prev.glasses }))}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      avatarDraft.glasses
                        ? 'bg-primary text-white'
                        : 'bg-card-subtle text-muted hover:text-ink'
                    }`}
                  >
                    {avatarDraft.glasses ? 'あり' : 'なし'}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <p className="text-xs font-semibold text-danger bg-danger/10 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-3">
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => void handleResetAvatarDefault()}
                className="px-3 py-2 text-[11px] font-bold rounded-full text-muted hover:bg-card-subtle hover:text-ink cursor-pointer disabled:opacity-50"
              >
                初期設定に戻す
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetEditDraft}
                  disabled={savingAvatar}
                  className="px-3.5 py-2 text-xs font-bold rounded-full bg-card-subtle text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  disabled={savingAvatar}
                  onClick={() => void handleSaveAvatar()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-full bg-primary text-white hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer disabled:opacity-50"
                >
                  {savingAvatar ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{savingAvatar ? '保存中…' : '保存する'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : mode === 'credentials' ? (
          /* ID・パスワードログイン設定モード */
          <form onSubmit={handleSaveCredentials} className="px-4 sm:px-5 pt-3.5 pb-5 space-y-3.5">
            <p className="m-0 text-center text-[11px] leading-relaxed text-muted">
              設定すると Google 未ログインの iPad や PC からでも ID＋パスワードで安全にログインできます（5回連続失敗で15分ロック）。
            </p>

            <div>
              <label className="block text-xs font-bold text-muted mb-1.5" htmlFor="cred-login-id">
                ユーザーID（半角英数字・_ / 3〜20文字）
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">
                  @
                </span>
                <input
                  id="cred-login-id"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  maxLength={20}
                  value={credLoginId}
                  onChange={(e) => setCredLoginId(e.target.value.replace(/^@+/, '').toLowerCase())}
                  placeholder="例: ryusei_01"
                  className="w-full pl-8 pr-3.5 py-2.5 text-sm font-mono rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1.5" htmlFor="cred-password">
                パスワード{credHasPassword ? '（変更する場合のみ入力）' : '（必須）'}
              </label>
              <input
                id="cred-password"
                type="password"
                autoComplete="new-password"
                maxLength={64}
                value={credPassword}
                onChange={(e) => setCredPassword(e.target.value)}
                placeholder="8文字以上・英字と数字を含む"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                required={!credHasPassword}
              />
              <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                <span className={credPassword.length >= 8 || (!credPassword && credHasPassword) ? 'text-reward-ink font-semibold' : 'text-muted'}>
                  8文字以上
                </span>
                <span className={(/[a-zA-Z]/.test(credPassword) && /[0-9]/.test(credPassword)) || (!credPassword && credHasPassword) ? 'text-reward-ink font-semibold' : 'text-muted'}>
                  英字＋数字
                </span>
              </div>
            </div>

            {error && (
              <p className="text-xs font-semibold text-danger bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line/60">
              {credHasPassword ? (
                <button
                  type="button"
                  onClick={() => void handleDisableCredentials()}
                  disabled={saving}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  IDログインを解除
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetEditDraft}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-bold rounded-full border border-line text-muted hover:text-ink cursor-pointer"
                >
                  戻る
                </button>
                <button
                  type="submit"
                  disabled={saving || credLoginId.trim().length < 3 || (!credHasPassword && credPassword.length < 8)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-full bg-primary-fill text-white hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                >
                  {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>保存する</span>
                </button>
              </div>
            </div>
          </form>
        ) : mode === 'device-approve' ? (
          /* 別端末ログイン承認モード */
          <div className="px-4 sm:px-5 pt-3.5 pb-5 space-y-3.5">
            {approveDoneDevice ? (
              <div className="space-y-3 text-center py-4">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-reward-soft text-reward-ink">
                  <Check size={24} />
                </div>
                <p className="m-0 text-sm font-bold text-ink">{approveDoneDevice} を承認しました</p>
                <p className="m-0 text-xs text-muted">数秒以内に別端末が自動ログインされます。</p>
                <button
                  type="button"
                  onClick={resetEditDraft}
                  className="px-5 py-2 text-xs font-bold rounded-full border border-line text-ink hover:bg-card-subtle cursor-pointer"
                >
                  戻る
                </button>
              </div>
            ) : (
              <>
                <p className="m-0 text-center text-[11px] leading-relaxed text-muted">
                  別端末のログイン画面（別端末タブ）に表示されている6桁の数字を入力してください。
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={approveCode}
                  onChange={(e) => void handleCheckApproveCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-4 py-3 text-center text-2xl font-mono font-bold tracking-[0.26em] rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                />
                {approvePreview?.valid && (
                  <div className="rounded-xl border border-primary/25 bg-primary-soft/60 px-3.5 py-2.5 text-center text-xs text-ink">
                    リクエスト元: <span className="font-bold">{approvePreview.deviceLabel}</span>
                  </div>
                )}
                {approvePreview && !approvePreview.valid && (
                  <p className="m-0 text-center text-xs text-danger">
                    {approvePreview.expired ? 'コードの有効期限が切れています。' : '有効なコードが見つかりません。'}
                  </p>
                )}
                {error && (
                  <p className="text-xs font-semibold text-danger bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-line/60">
                  <button
                    type="button"
                    onClick={resetEditDraft}
                    disabled={saving}
                    className="px-4 py-2 text-xs font-bold rounded-full border border-line text-muted hover:text-ink cursor-pointer"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={saving || !approvePreview?.valid}
                    onClick={() => void handleApproveDevice()}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-full bg-primary-fill text-white hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                    <span>ログインを承認</span>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : mode === 'migrate' ? (
          /* 旧アカウント引き継ぎモード */
          <form onSubmit={handleMigrateLegacy} className="px-4 sm:px-5 pt-3.5 pb-5 space-y-3.5">
            <p className="m-0 text-center text-[11px] text-muted">
              引き継ぐアカウントを選んでパスワードを入力すると、これまでの勉強記録と自習室アイテムを連携します。
            </p>

            <div>
              <p className="m-0 block text-xs font-bold text-muted mb-1.5">
                以前のアカウントを選ぶ
              </p>
              <LegacyAccountPicker
                selectedId={selectedLegacy?.id ?? ''}
                onSelect={(acc) => {
                  setSelectedLegacy(acc);
                  setError('');
                }}
                disabled={saving}
              />
            </div>

            {legacyAuthMethod === 'password' ? (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-muted" htmlFor="legacy-pw">
                  {selectedLegacy
                    ? `「${selectedLegacy.displayName}」のパスワード`
                    : '以前のパスワード'}
                </label>
                <div className="relative">
                  <input
                    id="legacy-pw"
                    type={showLegacyPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={legacyPassword}
                    onChange={(e) => setLegacyPassword(e.target.value)}
                    placeholder={selectedLegacy ? 'パスワードを入力' : '先にアカウントを選んでください'}
                    disabled={!selectedLegacy || saving}
                    className="w-full px-3.5 py-2 pr-10 text-sm font-mono rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLegacyPassword((v) => !v)}
                    disabled={!selectedLegacy}
                    aria-label={showLegacyPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-lg text-muted transition hover:bg-card-subtle hover:text-ink disabled:opacity-40 cursor-pointer"
                  >
                    {showLegacyPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLegacyAuthMethod('recovery');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                >
                  <KeyRound size={12} />
                  <span>パスワードを忘れた方はこちら（引き継ぎコードで連携）</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="m-0 rounded-xl bg-card-subtle/75 px-3 py-2 text-[11px] leading-relaxed text-muted">
                  パスワードを忘れた場合は、自習室のオーナー（先生・管理者）に「引き継ぎコード」を発行してもらい、受け取った8桁のコードを入力してください。
                </p>
                <div>
                  <label className="block text-xs font-bold text-muted mb-1.5" htmlFor="legacy-recovery-code">
                    引き継ぎコード（8桁）
                  </label>
                  <input
                    id="legacy-recovery-code"
                    type="text"
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                    placeholder={selectedLegacy ? '例: ABCD-2345' : '先にアカウントを選んでください'}
                    disabled={!selectedLegacy || saving}
                    maxLength={12}
                    className="w-full px-3.5 py-2 text-sm font-mono uppercase tracking-wider rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLegacyAuthMethod('password');
                    setError('');
                  }}
                  className="text-[11px] font-medium text-muted hover:text-ink hover:underline cursor-pointer"
                >
                  パスワード入力に戻る
                </button>
              </div>
            )}

            {error && (
              <p className="text-xs font-semibold text-danger bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line/60">
              <button
                type="button"
                onClick={resetEditDraft}
                disabled={saving}
                className="px-4 py-2 text-xs font-bold rounded-full border border-line text-muted hover:text-ink cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  !selectedLegacy ||
                  (legacyAuthMethod === 'recovery'
                    ? recoveryCode.replace(/[\s-]+/g, '').length < 8
                    : !legacyPassword.trim())
                }
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-full bg-primary text-white hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer disabled:opacity-50"
              >
                {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{saving ? '連携中…' : '引き継ぐ'}</span>
              </button>
            </div>
          </form>
        ) : (
          /* プロフィール編集モード */
          <form onSubmit={handleSave} className="px-4 sm:px-5 pt-4 pb-5 space-y-4">
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || saving}
                className="group relative block rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait"
                aria-label="アイコン画像を変更"
              >
                <StudentAvatar
                  avatarUrl={avatarUrl}
                  icon={student.icon}
                  color={color}
                  name={displayName}
                  size="xl"
                  shape="circle"
                  className="!ring-4 !ring-card-subtle shadow-sm"
                />
                <span className="absolute -bottom-0.5 -right-0.5 size-7 rounded-full bg-card-elevated border border-line text-ink shadow-sm grid place-items-center">
                  {uploading ? <LoaderCircle size={12} className="animate-spin" /> : <Camera size={12} />}
                </span>
              </button>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full bg-card-subtle border border-line hover:border-primary/50 text-ink hover:text-primary transition-all cursor-pointer disabled:opacity-50"
                >
                  <Camera size={13} className="text-primary" />
                  <span>{uploading ? 'アップロード中…' : avatarUrl ? '画像を変更' : '画像をアップロード'}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    disabled={uploading || saving}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full border border-line text-muted hover:text-danger hover:border-danger/40 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={12} />
                    <span>画像を消す</span>
                  </button>
                )}
              </div>
            </div>

            {/* 表示名 */}
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5" htmlFor="profile-display-name">
                表示名（ニックネーム）
              </label>
              <input
                id="profile-display-name"
                type="text"
                maxLength={20}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例: たろう"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                required
              />
            </div>

            {/* テーマカラー選択（バナー色にもリアルタイム反映） */}
            <div>
              <label className="block text-xs font-bold text-muted mb-2">
                マイカラー（バナー・レース色）
              </label>
              <div className="flex flex-wrap gap-2.5">
                {STUDENT_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                    setColor(c);
                    playAppSound('petal');
                  }}
                    style={{ backgroundColor: c }}
                    className={`size-8 rounded-full transition-transform cursor-pointer ${
                      color === c
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-card scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    aria-label={`色 ${c}`}
                  />
                ))}
              </div>
            </div>

            {error && (
              <p className="text-xs font-semibold text-danger bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line/60">
              <button
                type="button"
                onClick={resetEditDraft}
                disabled={saving || uploading}
                className="px-4 py-2 text-xs font-bold rounded-full border border-line text-muted hover:text-ink cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={saving || uploading || !displayName.trim()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-full bg-primary text-white hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer disabled:opacity-50"
              >
                {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{saving ? '保存中…' : '変更を保存'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {pendingCropFile && (
        <ImageCropModal
          file={pendingCropFile}
          mode="avatar"
          onCancel={() => setPendingCropFile(null)}
          onConfirm={(processedFile) => {
            setPendingCropFile(null);
            void uploadProcessedAvatar(processedFile);
          }}
        />
      )}
    </div>
  );
}
