import type { SchoolLevel } from './subject-classifier';

export const BOARD_REACTIONS = ['❤️', '🔥', '👍', '🎉', '👏', '👀'] as const;
export type BoardReactionEmoji = (typeof BOARD_REACTIONS)[number];

export const BOARD_BUCKET_LIMIT = 40;
export const BOARD_MAX_NOTE_LENGTH = 300;
export const BOARD_MAX_COMMENT_LENGTH = 300;
export const BOARD_MAX_COMMENTS_PER_POST = 50;
export const BOARD_NOTIFICATION_LIMIT = 40;

export interface TimelineNotification {
  id: string;
  type: 'comment' | 'mention';
  postId: string;
  postDate: string;
  postSnippet: string;
  actorId: string;
  actorName: string;
  actorColor: string;
  actorIcon: string;
  actorAvatarUrl?: string;
  commentId: string;
  commentText: string;
  createdAt: string;
}

export interface NotificationBoxDoc {
  studentId: string;
  items: TimelineNotification[];
  latestAt?: string | null;
  lastReadAt?: string | null;
  updatedAt: string;
}

export interface BoardComment {
  id: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  authorIcon: string;
  authorAvatarUrl?: string;
  text: string;
  createdAt: string;
  deleted?: boolean;
}

export interface BoardPost {
  id: string; // sessionId (or note uuid)
  kind?: 'study' | 'note';
  studentId: string;
  authorName: string;
  authorColor: string;
  authorIcon: string;
  authorAvatarUrl?: string;
  authorSchoolLevel?: SchoolLevel;
  date: string; // YYYY-MM-DD (JST)
  content: string;
  subject?: string;
  minutes?: number;
  evidencePath?: string;
  source?: 'manual' | 'live' | 'integration';
  createdAt: string;
  updatedAt: string;
  reactions?: Record<string, string[]>;
  comments?: BoardComment[];
}

export interface BoardMember {
  id: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
}

export interface BoardBucketDoc {
  boardId: string;
  bucketId: string;
  posts: BoardPost[];
  prevBucketId?: string | null;
  updatedAt: string;
}

export function isAllowedBoardReaction(emoji: unknown): emoji is BoardReactionEmoji {
  return typeof emoji === 'string' && (BOARD_REACTIONS as readonly string[]).includes(emoji);
}

/**
 * 直近バケットに投稿を upsert する純粋関数。
 * - 既存 ID がある場合は reactions / comments / createdAt を保持して内容のみ更新する。
 * - 新規投稿は先頭 (index 0) に挿入し、limit 超過分を末尾からアーカイブ対象として切り出す。
 */
export function upsertPostWithRotation(
  currentPosts: BoardPost[],
  incoming: Omit<BoardPost, 'reactions' | 'comments'> & {
    reactions?: Record<string, string[]>;
    comments?: BoardComment[];
  },
  limit = BOARD_BUCKET_LIMIT
): { latestPosts: BoardPost[]; overflowPosts: BoardPost[]; updatedExisting: boolean } {
  const existingIndex = currentPosts.findIndex((p) => p.id === incoming.id);
  if (existingIndex >= 0) {
    const existing = currentPosts[existingIndex];
    const merged: BoardPost = {
      ...existing,
      ...incoming,
      createdAt: existing.createdAt || incoming.createdAt,
      evidencePath:
        incoming.evidencePath !== undefined ? incoming.evidencePath : existing.evidencePath,
      reactions: existing.reactions || incoming.reactions || {},
      comments: existing.comments || incoming.comments || [],
    };
    const next = [...currentPosts];
    next[existingIndex] = merged;
    return { latestPosts: next, overflowPosts: [], updatedExisting: true };
  }

  const newPost: BoardPost = {
    ...incoming,
    reactions: incoming.reactions || {},
    comments: incoming.comments || [],
  };

  const combined = [newPost, ...currentPosts];
  if (combined.length <= limit) {
    return { latestPosts: combined, overflowPosts: [], updatedExisting: false };
  }
  return {
    latestPosts: combined.slice(0, limit),
    overflowPosts: combined.slice(limit),
    updatedExisting: false,
  };
}

/**
 * バケット内の投稿配列へリアクションをトグル適用する純粋関数
 */
export function toggleReactionOnBoardPosts(
  posts: BoardPost[],
  postId: string,
  emoji: string,
  studentId: string
): { posts: BoardPost[]; changed: boolean } {
  let changed = false;
  const next = posts.map((post) => {
    if (post.id !== postId) return post;
    const reactions: Record<string, string[]> = { ...(post.reactions || {}) };
    const currentUsers = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const idx = currentUsers.indexOf(studentId);
    if (idx >= 0) {
      currentUsers.splice(idx, 1);
    } else {
      currentUsers.push(studentId);
    }
    if (currentUsers.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = currentUsers;
    }
    changed = true;
    return { ...post, reactions };
  });
  return { posts: next, changed };
}

/**
 * バケット内の投稿へコメントを追加する純粋関数
 */
export function addCommentOnBoardPosts(
  posts: BoardPost[],
  postId: string,
  comment: BoardComment
): { posts: BoardPost[]; found: boolean; limitExceeded: boolean } {
  let found = false;
  let limitExceeded = false;
  const next = posts.map((post) => {
    if (post.id !== postId) return post;
    found = true;
    const current = Array.isArray(post.comments) ? post.comments : [];
    const activeCount = current.filter((c) => !c.deleted).length;
    if (activeCount >= BOARD_MAX_COMMENTS_PER_POST) {
      limitExceeded = true;
      return post;
    }
    return {
      ...post,
      comments: [...current, comment],
    };
  });
  return { posts: next, found, limitExceeded };
}

/**
 * バケット内の投稿コメントを削除（論理削除）する純粋関数
 */
export function deleteCommentOnBoardPosts(
  posts: BoardPost[],
  postId: string,
  commentId: string,
  actorStudentId: string
): {
  posts: BoardPost[];
  status: 200 | 403 | 404;
} {
  let status: 200 | 403 | 404 = 404;
  const next = posts.map((post) => {
    if (post.id !== postId) return post;
    const current = Array.isArray(post.comments) ? post.comments : [];
    const target = current.find((c) => c.id === commentId && !c.deleted);
    if (!target) {
      status = 404;
      return post;
    }
    if (target.authorId !== actorStudentId) {
      status = 403;
      return post;
    }
    status = 200;
    return {
      ...post,
      comments: current.map((c) =>
        c.id === commentId ? { ...c, deleted: true, text: '' } : c
      ),
    };
  });
  return { posts: next, status };
}
