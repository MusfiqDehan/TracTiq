"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneCall,
  PhoneOff,
  Radio,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  Video,
  VideoOff,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VideoTile } from "@/features/comms/components/VideoTile";
import type {
  ParticipantView,
  TransportSnapshot,
} from "@/features/comms/transport/types";
import type { RaisedHandRead } from "@/lib/types";
import { cn } from "@/lib/utils";

interface MediaCallStageProps {
  title: string;
  transport: TransportSnapshot;
  inCall: boolean;
  joiningCall: boolean;
  participantCount: number;
  isModerator: boolean;
  screenShareAllowed: boolean;
  hands: RaisedHandRead[];
  isLocalHandRaised: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleHandRaise: () => void;
  onPromote: (userId: string, canPublish: boolean) => Promise<void>;
  onMuteUser: (userId: string) => Promise<void>;
  onMuteAll: () => Promise<void>;
  compact?: boolean;
}

const PAGE_SIZE = 6;

const PROVIDER_LABELS: Record<string, string> = {
  local_webrtc: "Local WebRTC",
  livekit: "LiveKit SFU",
  cloudflare_realtime: "Cloudflare Realtime",
};

export function MediaCallStage({
  title,
  transport,
  inCall,
  joiningCall,
  participantCount,
  isModerator,
  screenShareAllowed,
  hands,
  isLocalHandRaised,
  onJoin,
  onLeave,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onToggleHandRaise,
  onPromote,
  onMuteUser,
  onMuteAll,
  compact = false,
}: MediaCallStageProps) {
  const [page, setPage] = useState(0);
  const [pinnedIdentity, setPinnedIdentity] = useState<string | null>(null);
  const [showParticipants, setShowParticipants] = useState(false);

  const raisedHandSet = useMemo(
    () => new Set(hands.map((h) => h.user_id)),
    [hands]
  );

  // Order speakers first, then active video, then listeners so paginated pages prioritize active voices
  const orderedParticipants = useMemo(() => {
    return [...transport.participants].sort((a, b) => {
      if (a.screenShareEnabled !== b.screenShareEnabled) {
        return a.screenShareEnabled ? -1 : 1;
      }
      if (a.isSpeaking !== b.isSpeaking) {
        return a.isSpeaking ? -1 : 1;
      }
      if (a.canPublish !== b.canPublish) {
        return a.canPublish ? -1 : 1;
      }
      if (a.isLocal !== b.isLocal) {
        return a.isLocal ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [transport.participants]);

  const screenPresenter: ParticipantView | undefined = useMemo(
    () => orderedParticipants.find((p) => p.screenShareEnabled && p.screenTrack),
    [orderedParticipants]
  );

  const pinnedParticipant: ParticipantView | undefined = useMemo(
    () =>
      pinnedIdentity
        ? orderedParticipants.find((p) => p.identity === pinnedIdentity)
        : undefined,
    [orderedParticipants, pinnedIdentity]
  );

  const totalPages = Math.max(1, Math.ceil(orderedParticipants.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleParticipants = orderedParticipants.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE
  );

  if (!inCall) {
    return (
      <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Radio className="h-4 w-4 text-[var(--accent-text)]" />
            <span className="text-sm font-bold text-[var(--text-primary)]">{title}</span>
            <Badge variant={participantCount > 0 ? "on-track" : "neutral"} dot>
              {participantCount > 0
                ? `${participantCount} in room`
                : "Room ready"}
            </Badge>
            <Badge variant="brand">
              {PROVIDER_LABELS[transport.provider] || transport.provider}
            </Badge>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Join native audio, HD video, and 1080p screen sharing with Simulcast &amp; role-mapped
            moderation (supports 50+ participants).
          </p>
          {transport.error && (
            <p className="text-xs font-medium text-[var(--status-danger-text)]">
              {transport.error}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={joiningCall}
          onClick={onJoin}
          data-testid="join-call-btn"
          className="shrink-0"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          <span>{joiningCall ? "Connecting..." : "Join Audio / Video"}</span>
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="media-call-stage"
      className="space-y-3 rounded-[12px] border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="on-track" dot>
            {transport.connectionState === "reconnecting"
              ? "Reconnecting"
              : `Live · ${PROVIDER_LABELS[transport.provider] || transport.provider}`}
          </Badge>
          <span className="text-xs font-bold text-[var(--text-primary)]">{title}</span>
          <span className="text-xs text-[var(--text-muted)]">
            {orderedParticipants.length}{" "}
            {orderedParticipants.length === 1 ? "participant" : "participants"}
          </span>
          {!transport.localCanPublish && (
            <Badge variant="warning">Listen-Only (Observer)</Badge>
          )}
          {hands.length > 0 && (
            <Badge variant="warning">
              <Hand className="mr-1 h-3 w-3" />
              {hands.length} hand{hands.length === 1 ? "" : "s"} raised
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px]">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="p-0.5 disabled:opacity-35 cursor-pointer"
                aria-label="Previous participant page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="tabular-nums font-semibold">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="p-0.5 disabled:opacity-35 cursor-pointer"
                aria-label="Next participant page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <Button
            type="button"
            size="sm"
            variant={showParticipants ? "primary" : "secondary"}
            onClick={() => setShowParticipants((v) => !v)}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Roster</span>
          </Button>
        </div>
      </div>

      {transport.error && (
        <div className="rounded-[8px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text)]">
          {transport.error}
        </div>
      )}

      {/* Spotlight Stage (Screen Share or Pinned Speaker) */}
      {(screenPresenter || pinnedParticipant) && (
        <VideoTile
          participant={(screenPresenter || pinnedParticipant)!}
          isScreenSpotlight={Boolean(screenPresenter)}
          isPinned={Boolean(pinnedParticipant)}
          hasHandRaised={raisedHandSet.has((screenPresenter || pinnedParticipant)!.identity)}
          onTogglePin={() => setPinnedIdentity(null)}
        />
      )}

      {/* Paginated Participant Grid (adaptiveStream pauses off-page tiles) */}
      <div
        className={cn(
          "grid gap-2.5",
          compact
            ? "grid-cols-2"
            : visibleParticipants.length <= 2
              ? "grid-cols-1 sm:grid-cols-2"
              : "grid-cols-2 lg:grid-cols-3"
        )}
      >
        {visibleParticipants.map((p) => (
          <VideoTile
            key={p.identity}
            participant={p}
            compact={compact}
            isPinned={pinnedIdentity === p.identity}
            hasHandRaised={raisedHandSet.has(p.identity)}
            onTogglePin={() =>
              setPinnedIdentity((curr) => (curr === p.identity ? null : p.identity))
            }
          />
        ))}
      </div>

      {/* Participants & Facilitator Moderation Roster */}
      {showParticipants && (
        <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              Participants &amp; Floor Moderation
            </span>
            {isModerator && (
              <Button type="button" size="sm" variant="secondary" onClick={onMuteAll}>
                <VolumeX className="h-3.5 w-3.5" />
                <span>Mute All</span>
              </Button>
            )}
          </div>

          {hands.length > 0 && (
            <div className="space-y-1.5 rounded-[8px] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2.5">
              <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--status-warning-text)]">
                Raised Hands Queue ({hands.length})
              </div>
              {hands.map((h) => (
                <div
                  key={h.user_id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-semibold text-[var(--text-primary)]">
                    {h.user_name}{" "}
                    <span className="font-normal text-[var(--text-muted)]">
                      ({h.user_role.replace("_", " ")})
                    </span>
                  </span>
                  {isModerator && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => onPromote(h.user_id, true)}
                    >
                      <UserCheck className="h-3 w-3" />
                      <span>Promote to Speaker</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-[var(--border-subtle)]">
            {orderedParticipants.map((p) => (
              <div
                key={p.identity}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {p.name}
                    {p.isLocal ? " (You)" : ""}
                  </span>
                  <Badge variant={p.canPublish ? "brand" : "warning"}>
                    {p.canPublish ? "Speaker" : "Listener"}
                  </Badge>
                </div>

                {isModerator && !p.isLocal && (
                  <div className="flex items-center gap-1.5">
                    {p.canPublish ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => onMuteUser(p.identity)}
                          title="Mute microphone"
                        >
                          <MicOff className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => onPromote(p.identity, false)}
                          title="Return to listen-only"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => onPromote(p.identity, true)}
                      >
                        <UserCheck className="h-3 w-3" />
                        <span>Promote</span>
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {transport.localCanPublish && (
            <>
              <Button
                type="button"
                size="sm"
                variant={transport.micEnabled ? "primary" : "secondary"}
                onClick={onToggleMic}
                data-testid="call-toggle-mic"
              >
                {transport.micEnabled ? (
                  <Mic className="h-3.5 w-3.5" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" />
                )}
                <span>{transport.micEnabled ? "Mute" : "Unmute"}</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant={transport.cameraEnabled ? "primary" : "secondary"}
                onClick={onToggleCamera}
                data-testid="call-toggle-cam"
              >
                {transport.cameraEnabled ? (
                  <Video className="h-3.5 w-3.5" />
                ) : (
                  <VideoOff className="h-3.5 w-3.5" />
                )}
                <span>{transport.cameraEnabled ? "Stop Video" : "Camera"}</span>
              </Button>

              {screenShareAllowed && transport.localCanScreenShare && (
                <Button
                  type="button"
                  size="sm"
                  variant={transport.screenShareEnabled ? "primary" : "secondary"}
                  onClick={onToggleScreenShare}
                  data-testid="call-toggle-screen"
                >
                  {transport.screenShareEnabled ? (
                    <MonitorOff className="h-3.5 w-3.5" />
                  ) : (
                    <MonitorUp className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {transport.screenShareEnabled ? "Stop Share" : "Share Screen"}
                  </span>
                </Button>
              )}
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant={isLocalHandRaised ? "primary" : "secondary"}
            onClick={onToggleHandRaise}
            data-testid="call-raise-hand"
          >
            <Hand className="h-3.5 w-3.5" />
            <span>{isLocalHandRaised ? "Lower Hand" : "Raise Hand"}</span>
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="destructive-solid"
          onClick={onLeave}
          data-testid="leave-call-btn"
        >
          <PhoneOff className="h-3.5 w-3.5" />
          <span>Leave</span>
        </Button>
      </div>
    </div>
  );
}
