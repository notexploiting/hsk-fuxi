import { beforeEach, expect, it, vi } from 'vitest';
import type { ChatMessage, ChatSession } from '../src/state/library';
import { requestChatReply, useChatReplies } from '../src/state/chatReplies';

const { chats, chatTurn } = vi.hoisted(() => ({
  chats: {} as Record<string, ChatSession>,
  chatTurn: vi.fn<(session: ChatSession) => Promise<ChatMessage>>(),
}));
vi.mock('../src/ai', () => ({ chatTurn }));
vi.mock('../src/state/library', () => ({
  useLibrary: {
    getState: () => ({ chats, saveChat: (session: ChatSession) => { chats[session.id] = session; } }),
  },
}));

function userMessage(id: string): ChatMessage {
  return { id, role: 'user', parts: [{ zh: '你好' }], at: 1 };
}

function reply(id: string): ChatMessage {
  return {
    id, role: 'assistant', parts: [{ zh: '你好！' }], at: 2,
    feedback: { ok: false, natural: '您好', explanation: id },
  };
}

function openChat(id: string, messages: ChatMessage[] = []): ChatSession {
  const session = { id, title: id, persona: 'friend', createdAt: 1, updatedAt: 1, messages };
  chats[id] = session;
  return session;
}

beforeEach(() => {
  chatTurn.mockReset();
  for (const id of Object.keys(chats)) delete chats[id];
  useChatReplies.setState({ requests: {} });
});

it('keeps out-of-order replies and feedback with their initiating chats and messages', async () => {
  const first = openChat('first', [userMessage('earlier'), userMessage('first-user')]);
  const second = openChat('second', [userMessage('second-user')]);
  let resolveFirst!: (message: ChatMessage) => void;
  chatTurn.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  chatTurn.mockResolvedValueOnce(reply('second-reply'));

  const pendingFirst = requestChatReply(first.id);
  expect(useChatReplies.getState().requests[first.id]?.status).toBe('pending');
  await expect(requestChatReply(first.id)).resolves.toBeUndefined();
  await requestChatReply(second.id);
  resolveFirst(reply('first-reply'));
  await pendingFirst;

  expect(chatTurn.mock.calls).toEqual([[first], [second]]);
  const [earlier, corrected, assistant] = chats[first.id].messages;
  expect(earlier.feedback).toBeUndefined();
  expect(corrected).toMatchObject({ id: 'first-user', feedback: { explanation: 'first-reply' } });
  expect(assistant.id).toBe('first-reply');
  expect(assistant.feedback).toBeUndefined();
  expect(chats[second.id].messages[0]).toMatchObject({ id: 'second-user', feedback: { explanation: 'second-reply' } });
  expect(chats[second.id].messages[1].id).toBe('second-reply');
});

it.each(['deleted', 'changed'] as const)('discards a reply if the initiating chat was %s', async (change) => {
  const session = openChat('chat', [userMessage('original')]);
  let resolveReply!: (message: ChatMessage) => void;
  chatTurn.mockImplementationOnce(() => new Promise((resolve) => { resolveReply = resolve; }));
  const pending = requestChatReply(session.id);

  if (change === 'deleted') delete chats[session.id];
  else chats[session.id] = { ...session, messages: [...session.messages, userMessage('newer')] };
  const latest = chats[session.id];
  resolveReply(reply('late'));

  await expect(pending).resolves.toBeUndefined();
  expect(chats[session.id]).toBe(latest);
  expect(useChatReplies.getState().requests[session.id]).toBeUndefined();
});

it('keeps a failed request retryable under its original chat', async () => {
  const session = openChat('chat', [userMessage('learner')]);
  chatTurn.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(reply('retried'));

  await requestChatReply(session.id);
  expect(chats[session.id]).toBe(session);
  expect(useChatReplies.getState().requests[session.id]).toEqual({ status: 'error', message: 'Offline' });
  await requestChatReply(session.id);
  expect(chatTurn.mock.calls).toEqual([[session], [session]]);
  expect(chats[session.id].messages.map(({ id }) => id)).toEqual(['learner', 'retried']);
  expect(useChatReplies.getState().requests[session.id]).toBeUndefined();
});
