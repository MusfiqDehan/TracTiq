"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ChatMessageRead } from "@/lib/types";
import { cn, formatChicagoTimestamp } from "@/lib/utils";

interface ChatPanelProps {
  messages: ChatMessageRead[];
  loading: boolean;
  currentUserId: string;
  isAdmin: boolean;
  typingUsers: string[];
  wsConnected: boolean;
  onSend: (body: string) => Promise<void>;
  onDelete: (messageId: string) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
  placeholder?: string;
  className?: string;
}

export function ChatPanel({
  messages,
  loading,
  currentUserId,
  isAdmin,
  typingUsers,
  wsConnected,
  onSend,
  onDelete,
  onTyping,
  placeholder = "Write a message to your team...",
  className,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    const text = draft.trim();
    setDraft("");
    onTyping(false);
    setSending(true);
    try {
      await onSend(text);
    } finally {
      setSending(false);
    }
  };

  const handleChange = (val: string) => {
    setDraft(val);
    onTyping(val.trim().length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTyping(false), 2000);
  };

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-text)]" />
          Live Channel
        </span>
        <Badge variant={wsConnected ? "on-track" : "neutral"} dot>
          {wsConnected ? "Connected" : "Syncing"}
        </Badge>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {loading && messages.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">
            Loading chat history...
          </p>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            No messages yet. Start the conversation below.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === currentUserId;
            const canDelete = mine || isAdmin;
            return (
              <div
                key={m.id}
                data-testid={`chat-msg-${m.id}`}
                className={cn(
                  "group flex flex-col gap-1",
                  mine ? "items-end" : "items-start"
                )}
              >
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {m.sender_name}
                  </span>
                  <span>·</span>
                  <span>{formatChicagoTimestamp(m.created_at)}</span>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(m.id)}
                      title="Delete message"
                      className="opacity-0 transition-opacity group-hover:opacity-100 text-[var(--status-danger-text)] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div
                  className={cn(
                    "max-w-[85%] rounded-[10px] border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words",
                    mine
                      ? "border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  )}
                >
                  {m.body}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {typingUsers.length > 0 && (
        <div className="px-4 pb-1 text-[11px] italic text-[var(--text-muted)]">
          {typingUsers.join(", ")} {typingUsers.length === 1 ? "is" : "are"} typing...
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
      >
        <Input
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={placeholder}
          data-testid="chat-input"
          className="flex-1"
        />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={sending || !draft.trim()}
          data-testid="chat-send-btn"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </Button>
      </form>
    </div>
  );
}
