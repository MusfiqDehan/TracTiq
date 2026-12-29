"use client";

import React, { useEffect, useRef } from "react";
import {
  Crown,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  Pin,
  PinOff,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AttachableTrack, ParticipantView } from "@/features/comms/transport/types";
import { cn } from "@/lib/utils";

interface VideoTileProps {
  participant: ParticipantView;
  isScreenSpotlight?: boolean;
  isPinned?: boolean;
  hasHandRaised?: boolean;
  onTogglePin?: () => void;
  compact?: boolean;
}

function TrackRenderer({
  track,
  kind,
  muted,
  className,
}: {
  track: AttachableTrack | null;
  kind: "video" | "audio";
  muted?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!track || !el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  if (!track) return null;
  if (kind === "audio") {
    return <audio ref={ref as React.RefObject<HTMLAudioElement>} autoPlay playsInline />;
  }
  return (
    <video
      ref={ref as React.RefObject<HTMLVideoElement>}
      autoPlay
      playsInline
      muted={muted}
      className={className}
    />
  );
}

export function VideoTile({
  participant,
  isScreenSpotlight = false,
  isPinned = false,
  hasHandRaised = false,
  onTogglePin,
  compact = false,
}: VideoTileProps) {
  const visualTrack = isScreenSpotlight
    ? participant.screenTrack
    : participant.cameraTrack;

  const initials = participant.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden rounded-[12px] border bg-[var(--bg-subtle)] transition-all",
        isScreenSpotlight ? "aspect-video w-full" : compact ? "h-28" : "aspect-video",
        participant.isSpeaking
          ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
          : "border-[var(--border-default)]"
      )}
    >
      {/* Remote audio track (never attach local mic audio to avoid echo) */}
      {!participant.isLocal && participant.audioTrack && (
        <TrackRenderer track={participant.audioTrack} kind="audio" />
      )}

      {visualTrack ? (
        <TrackRenderer
          track={visualTrack}
          kind="video"
          muted={participant.isLocal}
          className={cn(
            "h-full w-full",
            isScreenSpotlight ? "object-contain bg-black/90" : "object-cover"
          )}
        />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <div
            className={cn(
              "flex items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-subtle)] font-bold text-[var(--accent-text)]",
              compact ? "h-10 w-10 text-xs" : "h-14 w-14 text-base"
            )}
          >
            {initials || "?"}
          </div>
          {!participant.canPublish && (
            <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Listen-only
            </span>
          )}
        </div>
      )}

      {/* Top Overlay Badges */}
      <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {isScreenSpotlight && (
            <Badge variant="brand">
              <MonitorUp className="mr-1 h-3 w-3" />
              Screen Share
            </Badge>
          )}
          {participant.isModerator && (
            <Badge variant="neutral">
              <Crown className="mr-1 h-3 w-3" />
              Host
            </Badge>
          )}
          {hasHandRaised && (
            <Badge variant="warning">
              <Hand className="mr-1 h-3 w-3" />
              Hand
            </Badge>
          )}
        </div>

        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={isPinned ? "Unpin tile" : "Pin to spotlight"}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-black/55 text-white hover:bg-black/75 cursor-pointer"
          >
            {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Bottom Name & Mic Pill */}
      <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
        <div className="inline-flex max-w-[82%] items-center gap-1.5 rounded-[6px] bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">
          {participant.isSpeaking ? (
            <Volume2 className="h-3 w-3 shrink-0 text-[#74c69d]" />
          ) : participant.micEnabled ? (
            <Mic className="h-3 w-3 shrink-0 text-white/90" />
          ) : (
            <MicOff className="h-3 w-3 shrink-0 text-red-400" />
          )}
          <span className="truncate">
            {participant.name}
            {participant.isLocal ? " (You)" : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
