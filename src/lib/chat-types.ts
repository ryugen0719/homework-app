export const CHAT_REACTIONS = ['👍', '🔥', '🎉', '❤️', '🙏', '👀'] as const;
export type ChatReactionEmoji = (typeof CHAT_REACTIONS)[number];

export const CHAT_BUCKET_LIMIT = 60;
export const CHAT_MAX_TEXT_LENGTH = 500;

export type ChatRoomType = 'dm' | 'group';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderRole: 'teacher' | 'student';
  senderName: string;
  senderColor: string;
  senderIcon: string;
  senderAvatarUrl?: string;
  text: string;
  createdAt: string;
  deleted?: boolean;
  reactions?: Record<string, string[]>;
}

export interface ChatBucketDoc {
  roomId: string;
  bucketId: string;
  messages: ChatMessage[];
  prevBucketId?: string | null;
  updatedAt: string;
}

export interface ChatMemberReadState {
  userId: string;
  studentId: string;
  name: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  lastReadAt: string | null;
}

export interface ChatRoomSummary {
  roomId: string;
  type: ChatRoomType;
  title: string;
  subtitle?: string;
  studentId?: string;
  avatarUrl?: string;
  color?: string;
  icon?: string;
  lastMessageText?: string;
  lastMessageSender?: string;
  lastMessageAt?: string;
  unread: boolean;
  peerLastReadAt?: string | null;
  myLastReadAt?: string | null;
}

export function isAllowedReaction(emoji: unknown): emoji is ChatReactionEmoji {
  return typeof emoji === 'string' && (CHAT_REACTIONS as readonly string[]).includes(emoji);
}

/**
 * バケット内のメッセージ配列へリアクションをトグル適用する純粋関数
 */
export function toggleReactionOnMessages(
  messages: ChatMessage[],
  messageId: string,
  emoji: string,
  userId: string
): { messages: ChatMessage[]; changed: boolean } {
  let changed = false;
  const next = messages.map((msg) => {
    if (msg.id !== messageId || msg.deleted) return msg;
    const reactions: Record<string, string[]> = { ...(msg.reactions || {}) };
    const currentUsers = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const idx = currentUsers.indexOf(userId);
    if (idx >= 0) {
      currentUsers.splice(idx, 1);
    } else {
      currentUsers.push(userId);
    }
    if (currentUsers.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = currentUsers;
    }
    changed = true;
    return { ...msg, reactions };
  });
  return { messages: next, changed };
}

/**
 * 直近バケットに新しいメッセージを追加し、上限超過分をアーカイブ対象として切り出す
 */
export function appendMessageWithRotation(
  currentMessages: ChatMessage[],
  newMessage: ChatMessage,
  limit = CHAT_BUCKET_LIMIT
): { latestMessages: ChatMessage[]; overflowMessages: ChatMessage[] } {
  const combined = [...currentMessages, newMessage];
  if (combined.length <= limit) {
    return { latestMessages: combined, overflowMessages: [] };
  }
  const splitIdx = combined.length - limit;
  return {
    overflowMessages: combined.slice(0, splitIdx),
    latestMessages: combined.slice(splitIdx),
  };
}
