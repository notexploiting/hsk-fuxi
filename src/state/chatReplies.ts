import { create } from 'zustand';
import { chatTurn } from '../ai';
import { useLibrary, type ChatMessage } from './library';

type ReplyRequest = { status: 'pending' } | { status: 'error'; message: string };

// Keep reply status across room changes so a learner can return and retry a failure.
export const useChatReplies = create<{ requests: Record<string, ReplyRequest> }>(() => ({ requests: {} }));

export async function requestChatReply(chatId: string): Promise<ChatMessage | undefined> {
  const session = useLibrary.getState().chats[chatId];
  if (!session || useChatReplies.getState().requests[chatId]?.status === 'pending') return;

  const sourceMessage = session.messages.at(-1);
  useChatReplies.setState(({ requests }) => ({ requests: { ...requests, [chatId]: { status: 'pending' } } }));
  let failure: ReplyRequest | undefined;
  try {
    const reply = await chatTurn(session);
    const { chats, saveChat } = useLibrary.getState();
    const latest = chats[chatId];
    // A deleted chat or a changed conversation tail invalidates this response.
    if (!latest || latest.messages.at(-1)?.id !== sourceMessage?.id) return;

    const messages = [...latest.messages];
    if (reply.feedback && sourceMessage?.role === 'user') {
      const lastIndex = messages.length - 1;
      messages[lastIndex] = { ...messages[lastIndex], feedback: reply.feedback };
    }
    messages.push({ ...reply, feedback: undefined });
    saveChat({ ...latest, messages, updatedAt: Date.now() });
    return reply;
  } catch (error) {
    failure = { status: 'error', message: error instanceof Error ? error.message : String(error) };
  } finally {
    useChatReplies.setState(({ requests }) => {
      const next = { ...requests };
      if (failure) next[chatId] = failure;
      else delete next[chatId];
      return { requests: next };
    });
  }
}
