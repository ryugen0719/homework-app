import crypto from 'node:crypto';
import {
  ALL_CHEST_CATEGORIES,
  ALL_SUBJECT_CATEGORY_IDS,
  canPlaceItemInSlot,
  CHEST_INTERVAL_MINUTES,
  computeDeskLevel,
  createEmptyChestMap,
  createEmptySubjectMinutes,
  DESK_SLOTS,
  getChestItemsForCategory,
  getDeskItemById,
  getMilestoneItemsForCategory,
  getMilestoneThresholdsForCategory,
  getNextDeskLevelInfo,
  sanitizeDeskEquipped,
  sanitizeDeskRoomStatus,
  type DeskCategoryProgress,
  type DeskChestCategory,
  type DeskEquipped,
  type DeskMemberCollection,
  type DeskProgressView,
  type DeskPublicConfig,
  type DeskRewardDelta,
  type DeskRoomStatus,
  type DeskSlotId,
  type RoomStatusPresetId,
} from './study-desk';
import {
  isValidSchoolLevel,
  isValidSubjectCategoryId,
  resolveSessionSubject,
  type CustomSubject,
  type SchoolLevel,
  type SubjectCategoryId,
} from './subject-classifier';

interface DeskLedgerEntry {
  categoryId: SubjectCategoryId;
  minutes: number;
  updatedAt: string;
}

interface DeskProgressDoc {
  version: 1;
  startedAt: string;
  foldedBeforeAt?: string;
  baseSubjectMinutes: Record<SubjectCategoryId, number>;
  sessionLedger: Record<string, DeskLedgerEntry>;
  subjectMinutes: Record<SubjectCategoryId, number>;
  totalMinutes: number;
  chestsGrantedByCategory: Record<SubjectCategoryId, number>;
  pendingChests: Record<DeskChestCategory, number>;
  unlockedItems: string[];
  equipped: DeskEquipped;
  roomStatus?: DeskRoomStatus | null;
  updatedAt: string;
}

const MAX_LEDGER_ENTRIES = 800;
const FOLD_AGE_MS = 60 * 24 * 60 * 60 * 1000;

function deskDocRef(db: FirebaseFirestore.Firestore, studentId: string) {
  return db.collection('students').doc(studentId).collection('meta').doc('desk');
}

function studentDocRef(db: FirebaseFirestore.Firestore, studentId: string) {
  return db.collection('students').doc(studentId);
}

function sanitizeSubjectMinutesMap(raw: unknown): Record<SubjectCategoryId, number> {
  const result = createEmptySubjectMinutes();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const obj = raw as Record<string, unknown>;
  for (const cat of ALL_SUBJECT_CATEGORY_IDS) {
    const v = Math.floor(Number(obj[cat]) || 0);
    result[cat] = Math.max(0, v);
  }
  return result;
}

function sanitizeChestCountMap(raw: unknown): Record<DeskChestCategory, number> {
  const result = createEmptyChestMap();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const obj = raw as Record<string, unknown>;
  for (const cat of ALL_CHEST_CATEGORIES) {
    const v = Math.floor(Number(obj[cat]) || 0);
    result[cat] = Math.max(0, v);
  }
  return result;
}

function sanitizeUnlockedItems(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string') continue;
    if (seen.has(id)) continue;
    if (!getDeskItemById(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sanitizeLedger(raw: unknown): Record<string, DeskLedgerEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, DeskLedgerEntry> = {};
  for (const [sessionId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!sessionId || !entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const cat = isValidSubjectCategoryId(e.categoryId) ? e.categoryId : 'other';
    const minutes = Math.max(0, Math.floor(Number(e.minutes) || 0));
    const updatedAt = typeof e.updatedAt === 'string' ? e.updatedAt : '';
    if (minutes > 0) {
      out[sessionId] = { categoryId: cat, minutes, updatedAt };
    }
  }
  return out;
}

function createInitialDoc(nowIso: string): DeskProgressDoc {
  return {
    version: 1,
    startedAt: nowIso,
    baseSubjectMinutes: createEmptySubjectMinutes(),
    sessionLedger: {},
    subjectMinutes: createEmptySubjectMinutes(),
    totalMinutes: 0,
    chestsGrantedByCategory: createEmptySubjectMinutes(),
    pendingChests: createEmptyChestMap(),
    unlockedItems: [],
    equipped: {},
    updatedAt: nowIso,
  };
}

function parseDeskDoc(raw: unknown, nowIso: string): DeskProgressDoc {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialDoc(nowIso);
  }
  const d = raw as Record<string, unknown>;
  const baseSubjectMinutes = sanitizeSubjectMinutesMap(d.baseSubjectMinutes);
  const sessionLedger = sanitizeLedger(d.sessionLedger);
  const subjectMinutes = sanitizeSubjectMinutesMap(d.subjectMinutes);
  const totalMinutes = ALL_SUBJECT_CATEGORY_IDS.reduce((sum, c) => sum + subjectMinutes[c], 0);
  const chestsGrantedByCategory = sanitizeSubjectMinutesMap(d.chestsGrantedByCategory);
  const pendingChests = sanitizeChestCountMap(d.pendingChests);
  const unlockedItems = sanitizeUnlockedItems(d.unlockedItems);
  const unlockedSet = new Set(unlockedItems);
  const equippedRaw = sanitizeDeskEquipped(d.equipped);
  const equipped: DeskEquipped = {};
  for (const [slot, itemId] of Object.entries(equippedRaw)) {
    if (itemId && unlockedSet.has(itemId)) {
      equipped[slot as DeskSlotId] = itemId;
    }
  }

  return {
    version: 1,
    startedAt: typeof d.startedAt === 'string' && d.startedAt ? d.startedAt : nowIso,
    ...(typeof d.foldedBeforeAt === 'string' && d.foldedBeforeAt
      ? { foldedBeforeAt: d.foldedBeforeAt }
      : {}),
    baseSubjectMinutes,
    sessionLedger,
    subjectMinutes,
    totalMinutes,
    chestsGrantedByCategory,
    pendingChests,
    unlockedItems,
    equipped,
    roomStatus: sanitizeDeskRoomStatus(d.roomStatus),
    updatedAt: typeof d.updatedAt === 'string' && d.updatedAt ? d.updatedAt : nowIso,
  };
}

function buildPublicConfig(doc: DeskProgressDoc): DeskPublicConfig {
  return {
    level: computeDeskLevel(doc.totalMinutes),
    totalMinutes: doc.totalMinutes,
    equipped: doc.equipped,
    ...(doc.roomStatus ? { roomStatus: doc.roomStatus } : {}),
  };
}

function recomputeTotals(doc: DeskProgressDoc): void {
  const next = { ...doc.baseSubjectMinutes };
  for (const entry of Object.values(doc.sessionLedger)) {
    next[entry.categoryId] += entry.minutes;
  }
  doc.subjectMinutes = next;
  doc.totalMinutes = ALL_SUBJECT_CATEGORY_IDS.reduce((sum, c) => sum + next[c], 0);
}

function foldOldLedgerEntriesIfNeeded(doc: DeskProgressDoc, nowMs: number): void {
  const keys = Object.keys(doc.sessionLedger);
  if (keys.length <= MAX_LEDGER_ENTRIES) return;
  const cutoffMs = nowMs - FOLD_AGE_MS;
  const entries = Object.entries(doc.sessionLedger).sort((a, b) => {
    const ta = Date.parse(a[1].updatedAt) || 0;
    const tb = Date.parse(b[1].updatedAt) || 0;
    return ta - tb;
  });

  const keep: Record<string, DeskLedgerEntry> = {};
  const removeTargetCount = Math.max(100, entries.length - MAX_LEDGER_ENTRIES);
  let removed = 0;
  let maxFoldedMs = doc.foldedBeforeAt ? Date.parse(doc.foldedBeforeAt) || 0 : 0;
  let maxFoldedIso = doc.foldedBeforeAt || '';

  for (const [sid, entry] of entries) {
    const tMs = Date.parse(entry.updatedAt) || 0;
    if (removed < removeTargetCount && (tMs < cutoffMs || entries.length - removed > MAX_LEDGER_ENTRIES)) {
      doc.baseSubjectMinutes[entry.categoryId] += entry.minutes;
      if (tMs > maxFoldedMs && entry.updatedAt) {
        maxFoldedMs = tMs;
        maxFoldedIso = entry.updatedAt;
      }
      removed += 1;
    } else {
      keep[sid] = entry;
    }
  }
  doc.sessionLedger = keep;
  if (maxFoldedIso) {
    doc.foldedBeforeAt = maxFoldedIso;
  }
}

function buildProgressView(doc: DeskProgressDoc, started: boolean): DeskProgressView {
  const unlockedSet = new Set(doc.unlockedItems);
  const specialPool = getChestItemsForCategory('special');
  const specialUnlockedCount = specialPool.filter((i) => unlockedSet.has(i.id)).length;

  const categories: DeskCategoryProgress[] = ALL_SUBJECT_CATEGORY_IDS.map((categoryId) => {
    const minutes = doc.subjectMinutes[categoryId] || 0;
    const thresholds = getMilestoneThresholdsForCategory(categoryId);
    const nextMilestone = thresholds.find((m) => m > minutes) ?? null;
    const chestProgressMinutes = minutes % CHEST_INTERVAL_MINUTES;
    const nextChestMinutes = CHEST_INTERVAL_MINUTES - chestProgressMinutes;
    const rarePool = getChestItemsForCategory(categoryId);
    const rareUnlockedCount = rarePool.filter((i) => unlockedSet.has(i.id)).length;
    return {
      categoryId,
      minutes,
      nextMilestoneMinutes: nextMilestone,
      nextChestMinutes,
      chestProgressMinutes,
      pendingChests: doc.pendingChests[categoryId] || 0,
      rareUnlockedCount,
      rareTotalCount: rarePool.length,
      isRareCompleted: rarePool.length > 0 && rareUnlockedCount >= rarePool.length,
    };
  });

  const totalPendingChests = ALL_CHEST_CATEGORIES.reduce(
    (sum, cat) => sum + (doc.pendingChests[cat] || 0),
    0
  );

  return {
    startedAt: started ? doc.startedAt : null,
    level: computeDeskLevel(doc.totalMinutes),
    totalMinutes: doc.totalMinutes,
    nextLevel: getNextDeskLevelInfo(doc.totalMinutes),
    subjectMinutes: doc.subjectMinutes,
    pendingChests: doc.pendingChests,
    totalPendingChests,
    unlockedItems: doc.unlockedItems,
    equipped: doc.equipped,
    roomStatus: doc.roomStatus ?? null,
    categories,
    specialUnlockedCount,
    specialTotalCount: specialPool.length,
  };
}

function parseCustomSubjects(raw: unknown): CustomSubject[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomSubject[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.name !== 'string') continue;
    if (!isValidSubjectCategoryId(obj.categoryId)) continue;
    out.push({
      id: obj.id,
      name: obj.name,
      categoryId: obj.categoryId,
      color: typeof obj.color === 'string' ? obj.color : '#64748B',
    });
  }
  return out;
}

export async function getDeskProgressView(
  db: FirebaseFirestore.Firestore,
  studentId: string
): Promise<DeskProgressView> {
  const snap = await deskDocRef(db, studentId).get();
  const nowIso = new Date().toISOString();
  if (!snap.exists) {
    return buildProgressView(createInitialDoc(nowIso), false);
  }
  return buildProgressView(parseDeskDoc(snap.data(), nowIso), true);
}

export async function getDeskMemberCollection(
  db: FirebaseFirestore.Firestore,
  studentId: string
): Promise<DeskMemberCollection> {
  const snap = await deskDocRef(db, studentId).get();
  const nowIso = new Date().toISOString();
  if (!snap.exists) {
    return {
      studentId,
      level: 1,
      totalMinutes: 0,
      equipped: {},
      unlockedItems: [],
      roomStatus: null,
    };
  }
  const doc = parseDeskDoc(snap.data(), nowIso);
  return {
    studentId,
    level: computeDeskLevel(doc.totalMinutes),
    totalMinutes: doc.totalMinutes,
    equipped: doc.equipped,
    unlockedItems: doc.unlockedItems,
    roomStatus: doc.roomStatus ?? null,
  };
}

export interface DeskSessionChangeInput {
  sessionId: string;
  content?: string;
  subject?: string;
  minutes?: number;
  deleted?: boolean;
  isExisting?: boolean;
  oldCreatedAt?: string;
}

/**
 * 勉強記録の作成・更新・削除に合わせてデスク育成進捗をトランザクション更新する。
 * - 機能導入前の既存記録の編集・削除は対象外
 * - 高水位線（chestsGrantedByCategory）により修正・削除後の再入力での不正増殖を防止
 * - 一度獲得したアイテムは絶対に没収しない
 */
export async function applyDeskSessionChange(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  input: DeskSessionChangeInput
): Promise<DeskRewardDelta | null> {
  if (!studentId || !input.sessionId) return null;

  const sRef = studentDocRef(db, studentId);
  const dRef = deskDocRef(db, studentId);

  const studentSnap = await sRef.get();
  const sData = studentSnap.exists ? studentSnap.data() || {} : {};
  const customSubjects = parseCustomSubjects(sData.customSubjects);
  const schoolLevel: SchoolLevel = isValidSchoolLevel(sData.schoolLevel)
    ? sData.schoolLevel
    : 'high_school';

  const resolvedCategory: SubjectCategoryId = input.deleted
    ? 'other'
    : resolveSessionSubject(
        { subject: input.subject, content: input.content || '' },
        customSubjects,
        schoolLevel
      ).categoryId;

  const safeMinutes = input.deleted
    ? 0
    : Math.max(0, Math.min(1440, Math.floor(Number(input.minutes) || 0)));

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(dRef);
    const doc = snap.exists ? parseDeskDoc(snap.data(), nowIso) : createInitialDoc(nowIso);

    const hasInLedger = Object.prototype.hasOwnProperty.call(doc.sessionLedger, input.sessionId);

    // 機能導入前・または既に baseSubjectMinutes へ畳み込み済みの過去記録は再計上しない
    if (!hasInLedger && input.isExisting && input.oldCreatedAt) {
      const oldMs = Date.parse(input.oldCreatedAt);
      const startMs = Date.parse(doc.startedAt);
      const foldedMs = doc.foldedBeforeAt ? Date.parse(doc.foldedBeforeAt) : Number.NaN;
      if (
        (!Number.isNaN(oldMs) && !Number.isNaN(startMs) && oldMs < startMs) ||
        (!Number.isNaN(oldMs) && !Number.isNaN(foldedMs) && oldMs <= foldedMs)
      ) {
        return null;
      }
    }

    // 未登録の削除は何もしない
    if (input.deleted && !hasInLedger) {
      if (!snap.exists) {
        tx.set(dRef, doc);
      }
      return null;
    }

    const previousLevel = computeDeskLevel(doc.totalMinutes);
    const unlockedSet = new Set(doc.unlockedItems);
    const unlockedItemIds: string[] = [];
    const gainedChests: Partial<Record<DeskChestCategory, number>> = {};

    if (input.deleted || safeMinutes <= 0) {
      delete doc.sessionLedger[input.sessionId];
    } else {
      doc.sessionLedger[input.sessionId] = {
        categoryId: resolvedCategory,
        minutes: safeMinutes,
        updatedAt: nowIso,
      };
    }

    foldOldLedgerEntriesIfNeeded(doc, nowMs);
    recomputeTotals(doc);

    // マイルストーン確定解放チェック（非没収）
    for (const cat of ALL_SUBJECT_CATEGORY_IDS) {
      const mins = doc.subjectMinutes[cat] || 0;
      const milestones = getMilestoneItemsForCategory(cat);
      for (const item of milestones) {
        if (item.unlockMinutes && mins >= item.unlockMinutes && !unlockedSet.has(item.id)) {
          unlockedSet.add(item.id);
          doc.unlockedItems.push(item.id);
          unlockedItemIds.push(item.id);
        }
      }
    }

    // スペシャル宝箱の残り獲得可能数（未所持 − 未開封保有分）
    const specialPool = getChestItemsForCategory('special');
    const specialUnowned = specialPool.filter((i) => !unlockedSet.has(i.id)).length;
    let specialRemainingCapacity = Math.max(0, specialUnowned - (doc.pendingChests.special || 0));

    // 教科ごとの宝箱付与チェック（高水位線方式）
    for (const cat of ALL_SUBJECT_CATEGORY_IDS) {
      const mins = doc.subjectMinutes[cat] || 0;
      const earnedTotal = Math.floor(mins / CHEST_INTERVAL_MINUTES);
      const granted = doc.chestsGrantedByCategory[cat] || 0;
      if (earnedTotal <= granted) continue;

      const delta = earnedTotal - granted;
      doc.chestsGrantedByCategory[cat] = earnedTotal;

      const rarePool = getChestItemsForCategory(cat);
      const rareUnowned = rarePool.filter((i) => !unlockedSet.has(i.id)).length;
      let rareRemainingCapacity = Math.max(0, rareUnowned - (doc.pendingChests[cat] || 0));

      for (let i = 0; i < delta; i += 1) {
        if (rareRemainingCapacity > 0) {
          doc.pendingChests[cat] = (doc.pendingChests[cat] || 0) + 1;
          gainedChests[cat] = (gainedChests[cat] || 0) + 1;
          rareRemainingCapacity -= 1;
        } else if (specialRemainingCapacity > 0) {
          doc.pendingChests.special = (doc.pendingChests.special || 0) + 1;
          gainedChests.special = (gainedChests.special || 0) + 1;
          specialRemainingCapacity -= 1;
        }
      }
    }

    doc.updatedAt = nowIso;
    const newLevel = computeDeskLevel(doc.totalMinutes);

    tx.set(dRef, doc);
    tx.set(sRef, { deskConfig: buildPublicConfig(doc) }, { merge: true });

    const hasReward =
      unlockedItemIds.length > 0 ||
      Object.keys(gainedChests).length > 0 ||
      newLevel > previousLevel;

    if (!hasReward) return null;

    return {
      unlockedItemIds,
      gainedChests,
      previousLevel,
      newLevel,
      totalMinutes: doc.totalMinutes,
    };
  });
}

export interface OpenChestResult {
  itemId: string;
  actualCategory: DeskChestCategory;
  progress: DeskProgressView;
}

export async function openDeskChest(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  category: DeskChestCategory
): Promise<OpenChestResult> {
  const sRef = studentDocRef(db, studentId);
  const dRef = deskDocRef(db, studentId);
  const nowIso = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(dRef);
    if (!snap.exists) {
      throw new Error('NO_CHEST');
    }
    const doc = parseDeskDoc(snap.data(), nowIso);
    const available = doc.pendingChests[category] || 0;
    if (available <= 0) {
      throw new Error('NO_CHEST');
    }

    const unlockedSet = new Set(doc.unlockedItems);
    let actualCategory: DeskChestCategory = category;
    let pool = getChestItemsForCategory(category).filter((i) => !unlockedSet.has(i.id));

    if (pool.length === 0 && category !== 'special') {
      actualCategory = 'special';
      pool = getChestItemsForCategory('special').filter((i) => !unlockedSet.has(i.id));
    }

    if (pool.length === 0) {
      throw new Error('ALL_UNLOCKED');
    }

    const picked = pool[crypto.randomInt(pool.length)];
    doc.pendingChests[category] = available - 1;
    doc.unlockedItems.push(picked.id);
    doc.updatedAt = nowIso;

    tx.set(dRef, doc);
    tx.set(sRef, { deskConfig: buildPublicConfig(doc) }, { merge: true });

    return {
      itemId: picked.id,
      actualCategory,
      progress: buildProgressView(doc, true),
    };
  });
}

export async function equipDeskItem(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  slot: DeskSlotId,
  itemId: string | null
): Promise<DeskProgressView> {
  const sRef = studentDocRef(db, studentId);
  const dRef = deskDocRef(db, studentId);
  const nowIso = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(dRef);
    const doc = snap.exists ? parseDeskDoc(snap.data(), nowIso) : createInitialDoc(nowIso);

    if (itemId === null || itemId === '') {
      delete doc.equipped[slot];
    } else {
      const def = getDeskItemById(itemId);
      if (!def || !canPlaceItemInSlot(def, slot)) {
        throw new Error('INVALID_ITEM');
      }
      if (!doc.unlockedItems.includes(def.id)) {
        throw new Error('ITEM_LOCKED');
      }
      for (const s of DESK_SLOTS) {
        if (s.id !== slot && doc.equipped[s.id] === def.id) {
          delete doc.equipped[s.id];
        }
      }
      doc.equipped[slot] = def.id;
    }

    doc.updatedAt = nowIso;
    tx.set(dRef, doc);
    tx.set(sRef, { deskConfig: buildPublicConfig(doc) }, { merge: true });

    return buildProgressView(doc, true);
  });
}

export async function setDeskRoomStatus(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  input: { preset?: RoomStatusPresetId; text?: string } | null
): Promise<DeskProgressView> {
  const sRef = studentDocRef(db, studentId);
  const dRef = deskDocRef(db, studentId);
  const nowIso = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(dRef);
    const doc = snap.exists ? parseDeskDoc(snap.data(), nowIso) : createInitialDoc(nowIso);

    if (!input) {
      doc.roomStatus = null;
    } else {
      const sanitized = sanitizeDeskRoomStatus({
        preset: input.preset,
        text: input.text,
        updatedAt: nowIso,
      });
      doc.roomStatus = sanitized;
    }

    doc.updatedAt = nowIso;
    tx.set(dRef, doc);
    tx.set(sRef, { deskConfig: buildPublicConfig(doc) }, { merge: true });

    return buildProgressView(doc, true);
  });
}
