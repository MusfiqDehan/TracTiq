"use client";

import React, { useState } from "react";
import { MessageSquare, PhoneCall, Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/sheet";
import { useAuth } from "@/features/auth/auth-context";
import { ChatPanel } from "@/features/comms/components/ChatPanel";
import { MediaCallStage } from "@/features/comms/components/MediaCallStage";
import { useCommsRoom } from "@/features/comms/hooks/use-comms-room";
import { cn } from "@/lib/utils";

interface TeamCommsDrawerProps {
  teamId: string;
  teamName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TeamCommsDrawer({
  teamId,
  teamName,
  open,
  onOpenChange,
}: TeamCommsDrawerProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"chat" | "huddle">("chat");

  const comms = useCommsRoom({
    teamId,
    channelType: "team",
    enabled: Boolean(teamId && user),
  });

  if (!user) return null;

  return (
    <>
      {/* Floating Mini-Bar when user is in a live Huddle and collapses the drawer */}
      {comms.inCall && !open && (
        <div className="fixed right-4 bottom-20 z-40 flex items-center gap-2.5 rounded-full border border-[var(--accent-primary)] bg-[var(--bg-elevated)] px-4 py-2 shadow-md sm:bottom-5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-on-track-dot)]" />
          <span className="text-xs font-bold text-[var(--text-primary)]">
            {teamName} Huddle · {comms.transportState.participants.length} live
          </span>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => {
              setActiveTab("huddle");
              onOpenChange(true);
            }}
          >
            Expand
          </Button>
          <Button type="button" size="sm" variant="destructive-solid" onClick={comms.leaveCall}>
            Leave
          </Button>
        </div>
      )}

      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title={`${teamName} Comms`}
        description="Persistent Team Chat & Live SFU Huddle"
        desktopVariant="drawer"
        headerIcon={<Radio className="h-4 w-4 text-[var(--accent-text)]" />}
      >
        <div className="flex h-[calc(100dvh-5.5rem)] flex-col">
          {/* Switcher between Team Chat & Team Huddle */}
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
            {comms.chatEnabled && (
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  activeTab === "chat"
                    ? "border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]"
                    : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                )}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Team Chat</span>
              </button>
            )}

            {comms.audioVideoEnabled && (
              <button
                type="button"
                onClick={() => setActiveTab("huddle")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  activeTab === "huddle"
                    ? "border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]"
                    : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                )}
              >
                <PhoneCall className="h-3.5 w-3.5" />
                <span>Team Huddle</span>
                {(comms.inCall || comms.callParticipantCount > 0) && (
                  <Badge variant="on-track" dot>
                    {comms.inCall
                      ? comms.transportState.participants.length
                      : comms.callParticipantCount}
                  </Badge>
                )}
              </button>
            )}
          </div>

          {/* Active Pane */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {activeTab === "chat" && comms.chatEnabled ? (
              <ChatPanel
                messages={comms.messages}
                loading={comms.loadingMessages}
                currentUserId={user.id}
                isAdmin={user.role === "admin" || Boolean(user.is_super_admin)}
                typingUsers={comms.typingUsers}
                wsConnected={comms.wsConnected}
                onSend={comms.sendMessage}
                onDelete={comms.deleteMessage}
                onTyping={comms.sendTyping}
                placeholder={`Message ${teamName}...`}
              />
            ) : comms.audioVideoEnabled ? (
              <div className="p-4">
                <MediaCallStage
                  title={`${teamName} Huddle`}
                  transport={comms.transportState}
                  inCall={comms.inCall}
                  joiningCall={comms.joiningCall}
                  participantCount={comms.callParticipantCount}
                  isModerator={
                    Boolean(comms.activeSession?.is_moderator) ||
                    user.role === "admin" ||
                    Boolean(user.is_super_admin)
                  }
                  screenShareAllowed={comms.screenShareEnabled}
                  hands={comms.hands}
                  isLocalHandRaised={comms.isLocalHandRaised}
                  onJoin={comms.joinCall}
                  onLeave={comms.leaveCall}
                  onToggleMic={comms.toggleMic}
                  onToggleCamera={comms.toggleCamera}
                  onToggleScreenShare={comms.toggleScreenShare}
                  onToggleHandRaise={comms.toggleHandRaise}
                  onPromote={comms.promoteParticipant}
                  onMuteUser={comms.muteParticipant}
                  onMuteAll={comms.muteAll}
                  compact
                />
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                Team Chat and Huddles are currently disabled by your administrator.
              </div>
            )}
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
}
