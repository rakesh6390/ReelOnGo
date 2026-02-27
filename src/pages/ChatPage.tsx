import { useEffect, useMemo, useRef, useState } from "react";
import { createApi, useAuth, type AuthUser } from "../state/auth";
import { connectSocket, type ChatSocket } from "../lib/socket";

type Message = {
  _id: string;
  conversationId: string;
  sender: string;
  receiver: string;
  content: string;
  read: boolean;
  createdAt: string;
};

type Conversation = {
  _id: string;
  otherId: string | null;
  otherUser: AuthUser | null;
  lastMessage: Message | null;
  updatedAt: string;
  unreadCount: number;
};

function formatTime(ts?: string) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatLastSeen(ts?: string | null) {
  if (!ts) return "";
  const d = new Date(ts);
  return `Last seen at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export default function ChatPage() {
  const { user, token, logout, setAuth } = useAuth();
  const api = useMemo(() => createApi(token), [token]);

  const socketRef = useRef<ChatSocket | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [composer, setComposer] = useState("");
  const [typingFrom, setTypingFrom] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState("");
  const [userResults, setUserResults] = useState<AuthUser[]>([]);

  const messageListRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const typingEmitRef = useRef<number>(0);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileAbout, setProfileAbout] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  function openProfile() {
    if (!user) return;
    setProfileName(user.name || "");
    setProfileAbout(user.about || "");
    setAvatarFile(null);
    setProfileError(null);
    setProfileOpen(true);
  }

  async function saveProfile() {
    if (!user) return;
    setProfileError(null);
    setProfileSaving(true);
    try {
      const payload: any = {};
      const nextName = profileName.trim();
      const nextAbout = profileAbout;
      if (nextName !== (user.name || "")) payload.name = nextName;
      if ((nextAbout || "") !== (user.about || "")) payload.about = nextAbout;
      const res = await api.patch("/api/users/me", payload);
      setAuth({ user: res.data.user, token });
      setProfileOpen(false);
    } catch (err: any) {
      setProfileError(err?.response?.data?.message || "Failed to update profile");
    } finally {
      setProfileSaving(false);
    }
  }

  async function uploadAvatar() {
    if (!user || !avatarFile) return;
    setProfileError(null);
    setAvatarUploading(true);
    try {
      const fd = new FormData();
      fd.append("avatar", avatarFile);
      const res = await api.post("/api/users/me/avatar", fd, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      setAuth({ user: res.data.user, token });
      setAvatarFile(null);
    } catch (err: any) {
      setProfileError(err?.response?.data?.message || "Avatar upload failed");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function loadConversations() {
    setLoadingList(true);
    try {
      const res = await api.get("/api/conversations");
      const next = (res.data.conversations || []) as Conversation[];
      setConversations(next);
      return next;
    } finally {
      setLoadingList(false);
    }
  }

  async function loadMessages(conversationId: string, nextPage: number, mode: "replace" | "prepend") {
    setLoadingMore(true);
    const container = messageListRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const prevScrollTop = container?.scrollTop || 0;
    try {
      const res = await api.get(`/api/messages/${conversationId}?page=${nextPage}&limit=20`);
      const batch: Message[] = res.data.messages || [];
      setHasMore(Boolean(res.data.hasMore));
      setPage(nextPage);
      setMessages((prev) => (mode === "replace" ? batch : [...batch, ...prev]));
      queueMicrotask(() => {
        const el = messageListRef.current;
        if (!el) return;
        if (mode === "replace") {
          el.scrollTop = el.scrollHeight;
        } else {
          const nextScrollHeight = el.scrollHeight;
          el.scrollTop = nextScrollHeight - prevScrollHeight + prevScrollTop;
        }
      });
    } finally {
      setLoadingMore(false);
    }
  }

  async function markAsRead(conversationId: string) {
    socketRef.current?.emit("mark-as-read", { conversationId });
    setConversations((prev) =>
      prev.map((c) => (c._id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
  }

  useEffect(() => {
    if (!user) return;
    loadConversations().catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (socketRef.current) return;

    const socket = connectSocket(token);
    socketRef.current = socket;

    socket.on("receive-message", (msg: Message) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c._id === msg.conversationId);
        if (idx === -1) return prev;
        const next = [...prev];
        const current = next[idx];
        const isIncoming = msg.receiver === user._id;
        const unread = activeConversation?._id === msg.conversationId ? 0 : isIncoming ? (current.unreadCount || 0) + 1 : current.unreadCount || 0;
        next[idx] = { ...current, lastMessage: msg, updatedAt: msg.createdAt, unreadCount: unread };
        next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        return next;
      });

      if (activeConversation?._id === msg.conversationId) {
        setMessages((prev) => [...prev, msg]);
        queueMicrotask(() => {
          const el = messageListRef.current;
          if (!el) return;
          const nearBottom = el.scrollHeight - (el.scrollTop + el.clientHeight) < 200;
          if (nearBottom) el.scrollTop = el.scrollHeight;
        });
        if (msg.receiver === user._id) markAsRead(msg.conversationId).catch(() => {});
      }
    });

    socket.on("typing", (payload: { from: string; isTyping: boolean }) => {
      if (!activeConversation?.otherId) return;
      if (payload.from !== activeConversation.otherId) return;
      if (!payload.isTyping) {
        setTypingFrom(null);
        return;
      }
      setTypingFrom(payload.from);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => setTypingFrom(null), 2500);
    });

    socket.on("presence-update", (payload: { userId: string; isOnline: boolean; lastSeen: string | null }) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.otherId === payload.userId && c.otherUser
            ? { ...c, otherUser: { ...c.otherUser, isOnline: payload.isOnline, lastSeen: payload.lastSeen } }
            : c
        )
      );
      setUserResults((prev) =>
        prev.map((u) => (u._id === payload.userId ? { ...u, isOnline: payload.isOnline, lastSeen: payload.lastSeen } : u))
      );
    });

    socket.on("message-read", (payload: { conversationId: string; readerId: string }) => {
      if (payload.conversationId !== activeConversation?._id) return;
      setMessages((prev) =>
        prev.map((m) => (m.sender === user._id ? { ...m, read: true } : m))
      );
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user, token, activeConversation?.otherId, activeConversation?._id]);

  async function openConversation(c: Conversation) {
    setActiveConversation(c);
    setMessages([]);
    setHasMore(true);
    await loadMessages(c._id, 1, "replace");
    await markAsRead(c._id);
  }

  async function searchUsers(q: string) {
    const query = q.trim();
    setUserSearch(q);
    if (!query) {
      setUserResults([]);
      return;
    }
    const res = await api.get(`/api/users?search=${encodeURIComponent(query)}`);
    setUserResults(res.data.users || []);
  }

  async function startChatWith(u: AuthUser) {
    const res = await api.get(`/api/conversations/with/${u._id}`);
    const nextList = await loadConversations();
    const convo = (res.data.conversation || null) as Conversation | null;
    if (convo) {
      const picked =
        nextList?.find((c) => c._id === convo._id) ||
        ({ ...convo, otherId: u._id, otherUser: u, lastMessage: null, unreadCount: 0 } as any);
      await openConversation(picked);
      setUserSearch("");
      setUserResults([]);
    }
  }

  function emitTyping(receiverId: string, isTyping: boolean) {
    const now = Date.now();
    if (isTyping && now - typingEmitRef.current < 700) return;
    typingEmitRef.current = now;
    socketRef.current?.emit("typing", { receiverId, isTyping });
  }

  async function sendMessage() {
    if (!activeConversation?.otherId) return;
    const content = composer.trim();
    if (!content) return;
    setComposer("");
    emitTyping(activeConversation.otherId, false);

    socketRef.current?.emit(
      "send-message",
      { receiverId: activeConversation.otherId, content },
      (ack: any) => {
        if (!ack?.ok) return;
      }
    );
  }

  function onScrollMessages() {
    const el = messageListRef.current;
    if (!el) return;
    if (el.scrollTop < 80 && hasMore && !loadingMore && activeConversation) {
      loadMessages(activeConversation._id, page + 1, "prepend").catch(() => {});
    }
  }

  const activeOther = activeConversation?.otherUser || null;
  const headerSubtitle =
    activeOther?.isOnline ? "Online" : activeOther?.lastSeen ? formatLastSeen(activeOther.lastSeen) : "";

  return (
    <div className="h-full text-white">
      <div className="h-full max-w-6xl mx-auto p-3">
        <div className="h-full rounded-2xl border border-white/10 bg-white/5 overflow-hidden grid grid-cols-1 md:grid-cols-[340px_1fr]">
          <aside className="border-b md:border-b-0 md:border-r border-white/10">
            <div className="p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold">Chats</div>
                <div className="text-xs text-white/60">{loadingList ? "Loading..." : `${conversations.length} conversations`}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={openProfile}
                  className="h-9 w-9 rounded-full overflow-hidden border border-white/10 bg-white/5 hover:bg-white/10 flex items-center justify-center text-sm font-semibold"
                  title="Profile"
                  aria-label="Open profile"
                >
                  {user?.avatar ? (
                    <img src={user.avatar} alt="profile photo" className="h-full w-full object-cover" />
                  ) : (
                    <span>{(user?.name || "?").slice(0, 1).toUpperCase()}</span>
                  )}
                </button>
                <button
                  onClick={logout}
                  className="text-xs rounded-lg border border-white/10 px-2 py-1 hover:bg-white/10"
                >
                  Logout
                </button>
              </div>
            </div>

            <div className="px-4 pb-3">
              <input
                value={userSearch}
                onChange={(e) => searchUsers(e.target.value).catch(() => {})}
                placeholder="Search users to start chat..."
                className="w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
              />
              {userResults.length ? (
                <div className="mt-2 rounded-xl border border-white/10 bg-black/20 overflow-hidden">
                  {userResults.slice(0, 8).map((u) => (
                    <button
                      key={u._id}
                      onClick={() => startChatWith(u).catch(() => {})}
                      className="w-full text-left px-3 py-2 hover:bg-white/10 flex items-center justify-between"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{u.name}</div>
                        <div className="text-xs text-white/60 truncate">{u.about || u.email}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${u.isOnline ? "bg-emerald-400" : "bg-white/20"}`} />
                        <span className="text-xs text-white/50">Start</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="px-2 pb-2 overflow-y-auto max-h-[calc(100vh-220px)]">
              {conversations.map((c) => {
                const selected = c._id === activeConversation?._id;
                return (
                  <button
                    key={c._id}
                    onClick={() => openConversation(c).catch(() => {})}
                    className={`w-full text-left px-3 py-3 rounded-xl hover:bg-white/10 flex gap-3 ${selected ? "bg-white/10" : ""}`}
                  >
                    <div className="mt-1">
                      <span
                        className={`h-2.5 w-2.5 rounded-full inline-block ${
                          c.otherUser?.isOnline ? "bg-emerald-400" : "bg-white/20"
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium truncate">{c.otherUser?.name || "Unknown"}</div>
                        <div className="text-xs text-white/50">{formatTime(c.lastMessage?.createdAt || c.updatedAt)}</div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm text-white/60 truncate">
                          {c.lastMessage ? c.lastMessage.content : "No messages yet"}
                        </div>
                        {c.unreadCount ? (
                          <div className="text-xs bg-sky-600 rounded-full px-2 py-0.5">{c.unreadCount}</div>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <main className="flex flex-col min-h-[60vh]">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              {activeOther ? (
                <div className="min-w-0">
                  <div className="font-semibold truncate">{activeOther.name}</div>
                  <div className="text-xs text-white/60 truncate">{typingFrom ? "Typing..." : headerSubtitle}</div>
                </div>
              ) : (
                <div className="text-sm text-white/60">Select a conversation or search a user to start</div>
              )}
            </div>

            <div
              ref={messageListRef}
              onScroll={onScrollMessages}
              className="flex-1 overflow-y-auto p-4 space-y-2 bg-black/20"
            >
              {activeConversation && loadingMore && page > 1 ? (
                <div className="text-center text-xs text-white/50">Loading...</div>
              ) : null}

              {messages.map((m) => {
                const mine = m.sender === user!._id;
                const bubble = mine ? "bg-sky-600/80" : "bg-white/10";
                const align = mine ? "justify-end" : "justify-start";
                const ticks = mine ? (m.read ? "✓✓" : "✓") : "";
                const tickColor = mine ? (m.read ? "text-sky-200" : "text-white/70") : "";
                return (
                  <div key={m._id} className={`flex ${align}`}>
                    <div className={`max-w-[78%] rounded-2xl px-3 py-2 ${bubble}`}>
                      <div className="text-sm whitespace-pre-wrap break-words">{m.content}</div>
                      <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-white/70">
                        <span>{formatTime(m.createdAt)}</span>
                        {mine ? <span className={tickColor}>{ticks}</span> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 border-t border-white/10">
              <div className="flex gap-2">
                <input
                  value={composer}
                  onChange={(e) => {
                    setComposer(e.target.value);
                    if (activeConversation?.otherId) emitTyping(activeConversation.otherId, true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage().catch(() => {});
                    }
                  }}
                  disabled={!activeConversation}
                  placeholder={activeConversation ? "Type a message..." : "Select a chat to start messaging"}
                  className="flex-1 rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60"
                />
                <button
                  onClick={() => sendMessage().catch(() => {})}
                  disabled={!activeConversation}
                  className="rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-4 font-medium"
                >
                  Send
                </button>
              </div>
              <div className="mt-2 text-xs text-white/40">
                Tip: scroll up to load older messages.
              </div>
            </div>
          </main>
        </div>
      </div>

      {profileOpen ? (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-zinc-950/80 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg font-semibold">Your profile</div>
                <div className="text-xs text-white/60">Update display name, about, and profile picture</div>
              </div>
              <button
                onClick={() => setProfileOpen(false)}
                className="text-xs rounded-lg border border-white/10 px-2 py-1 hover:bg-white/10"
              >
                Close
              </button>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <div className="h-14 w-14 rounded-2xl overflow-hidden border border-white/10 bg-white/5 flex items-center justify-center">
                {user?.avatar ? (
                  <img src={user.avatar} alt="avatar" className="h-full w-full object-cover" />
                ) : (
                  <div className="text-sm text-white/50">{(user?.name || "?").slice(0, 1).toUpperCase()}</div>
                )}
              </div>
              <div className="flex-1">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-white/70 file:mr-3 file:rounded-lg file:border file:border-white/10 file:bg-white/5 file:px-3 file:py-1.5 file:text-white file:hover:bg-white/10"
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={() => uploadAvatar().catch(() => {})}
                    disabled={!avatarFile || avatarUploading}
                    className="text-xs rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-3 py-1.5 font-medium"
                  >
                    {avatarUploading ? "Uploading..." : "Upload photo"}
                  </button>
                  {avatarFile ? (
                    <div className="text-xs text-white/50 truncate max-w-[240px]">{avatarFile.name}</div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-sm text-white/70">Display name</label>
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
                  placeholder="Your name"
                />
              </div>
              <div>
                <label className="text-sm text-white/70">About</label>
                <textarea
                  value={profileAbout}
                  onChange={(e) => setProfileAbout(e.target.value)}
                  className="mt-1 w-full min-h-[90px] rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
                  placeholder="A short status (max 160 chars)"
                  maxLength={160}
                />
                <div className="mt-1 text-xs text-white/40">{profileAbout.length}/160</div>
              </div>

              {profileError ? <div className="text-sm text-red-300">{profileError}</div> : null}

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  onClick={() => setProfileOpen(false)}
                  className="text-xs rounded-lg border border-white/10 px-3 py-2 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  onClick={() => saveProfile().catch(() => {})}
                  disabled={profileSaving}
                  className="text-xs rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-3 py-2 font-medium"
                >
                  {profileSaving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
