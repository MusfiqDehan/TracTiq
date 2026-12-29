import {
  ConnectionQuality,
  ConnectionState,
  type LocalParticipant,
  type Participant,
  type RemoteParticipant,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from "livekit-client";
import type { MediaSessionRead } from "@/lib/types";
import type {
  AttachableTrack,
  MediaTransportAdapter,
  ParticipantView,
  TransportConnectionState,
  TransportListener,
  TransportSnapshot,
} from "./types";

function parseMeta(raw: string | undefined): { role: string; isModerator: boolean } {
  if (!raw) return { role: "team_member", isModerator: false };
  try {
    const parsed = JSON.parse(raw) as { role?: string; is_moderator?: boolean };
    return {
      role: parsed.role || "team_member",
      isModerator: Boolean(parsed.is_moderator),
    };
  } catch {
    return { role: "team_member", isModerator: false };
  }
}

function mapQuality(q: ConnectionQuality): ParticipantView["connectionQuality"] {
  if (q === ConnectionQuality.Excellent) return "excellent";
  if (q === ConnectionQuality.Good) return "good";
  if (q === ConnectionQuality.Poor) return "poor";
  return "unknown";
}

function mapConnectionState(state: ConnectionState): TransportConnectionState {
  if (state === ConnectionState.Connected) return "connected";
  if (state === ConnectionState.Connecting) return "connecting";
  if (
    state === ConnectionState.Reconnecting ||
    state === ConnectionState.SignalReconnecting
  ) {
    return "reconnecting";
  }
  return "disconnected";
}

function toAttachable(
  track: { sid?: string; attach: (el?: HTMLMediaElement) => HTMLMediaElement; detach: (el?: HTMLMediaElement) => HTMLMediaElement[] } | undefined
): AttachableTrack | null {
  if (!track) return null;
  return {
    sid: track.sid || "local",
    attach: (el) => track.attach(el),
    detach: (el) => track.detach(el),
  };
}

function participantToView(
  p: Participant,
  isLocal: boolean,
  activeSpeakers: Set<string>,
  fallbackCanPublish: boolean
): ParticipantView {
  const meta = parseMeta(p.metadata);
  const camPub = p.getTrackPublication(Track.Source.Camera);
  const screenPub = p.getTrackPublication(Track.Source.ScreenShare);
  const micPub = p.getTrackPublication(Track.Source.Microphone);

  const canPublish =
    p.permissions?.canPublish !== undefined
      ? Boolean(p.permissions.canPublish)
      : fallbackCanPublish;

  return {
    identity: p.identity,
    name: p.name || p.identity,
    role: meta.role,
    isLocal,
    isModerator: meta.isModerator,
    canPublish,
    isSpeaking: activeSpeakers.has(p.identity) || p.isSpeaking,
    micEnabled: Boolean(micPub && !micPub.isMuted && micPub.track),
    cameraEnabled: Boolean(camPub && !camPub.isMuted && camPub.track),
    screenShareEnabled: Boolean(screenPub && !screenPub.isMuted && screenPub.track),
    connectionQuality: mapQuality(p.connectionQuality),
    cameraTrack: camPub && !camPub.isMuted ? toAttachable(camPub.track) : null,
    screenTrack: screenPub && !screenPub.isMuted ? toAttachable(screenPub.track) : null,
    audioTrack: !isLocal && micPub && !micPub.isMuted ? toAttachable(micPub.track) : null,
  };
}

export class LiveKitTransportAdapter implements MediaTransportAdapter {
  readonly provider = "livekit" as const;

  private room: Room | null = null;
  private listeners = new Set<TransportListener>();
  private activeSpeakers = new Set<string>();
  private sessionMeta: MediaSessionRead | null = null;
  private snapshot: TransportSnapshot = {
    provider: "livekit",
    connectionState: "disconnected",
    participants: [],
    activeSpeakerIds: [],
    localCanPublish: false,
    localCanScreenShare: false,
    micEnabled: false,
    cameraEnabled: false,
    screenShareEnabled: false,
    error: null,
  };

  getSnapshot(): TransportSnapshot {
    return this.snapshot;
  }

  subscribe(listener: TransportListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial?: Partial<TransportSnapshot>): void {
    if (partial) {
      this.snapshot = { ...this.snapshot, ...partial };
    }
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private rebuildSnapshot(error: string | null = this.snapshot.error): void {
    const room = this.room;
    if (!room) {
      this.emit({
        connectionState: "disconnected",
        participants: [],
        activeSpeakerIds: [],
        micEnabled: false,
        cameraEnabled: false,
        screenShareEnabled: false,
        error,
      });
      return;
    }

    const local: LocalParticipant = room.localParticipant;
    const remotes: RemoteParticipant[] = Array.from(room.remoteParticipants.values());
    const localCanPublish =
      local.permissions?.canPublish !== undefined
        ? Boolean(local.permissions.canPublish)
        : Boolean(this.sessionMeta?.can_publish);

    const sources = local.permissions?.canPublishSources ?? [];
    const screenProto = Track.sourceToProto(Track.Source.ScreenShare);
    const localCanScreenShare =
      localCanPublish &&
      (sources.length === 0
        ? Boolean(this.sessionMeta?.can_screen_share)
        : sources.includes(screenProto));

    const views: ParticipantView[] = [
      participantToView(local, true, this.activeSpeakers, localCanPublish),
      ...remotes.map((r) => participantToView(r, false, this.activeSpeakers, true)),
    ];

    const localView = views[0];
    this.emit({
      connectionState: mapConnectionState(room.state),
      participants: views,
      activeSpeakerIds: Array.from(this.activeSpeakers),
      localCanPublish,
      localCanScreenShare,
      micEnabled: localView.micEnabled,
      cameraEnabled: localView.cameraEnabled,
      screenShareEnabled: localView.screenShareEnabled,
      error,
    });
  }

  async connect(session: MediaSessionRead): Promise<void> {
    await this.disconnect();
    this.sessionMeta = session;
    this.emit({
      connectionState: "connecting",
      localCanPublish: session.can_publish,
      localCanScreenShare: session.can_screen_share,
      error: null,
    });

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: VideoPresets.h720.resolution,
      },
      publishDefaults: {
        simulcast: true,
        videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        screenShareEncoding: VideoPresets.h1080.encoding,
      },
    });
    this.room = room;

    const refresh = () => this.rebuildSnapshot(null);

    room
      .on(RoomEvent.ConnectionStateChanged, refresh)
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackSubscribed, refresh)
      .on(RoomEvent.TrackUnsubscribed, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ParticipantPermissionsChanged, refresh)
      .on(RoomEvent.ConnectionQualityChanged, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        this.activeSpeakers = new Set(speakers.map((s) => s.identity));
        this.rebuildSnapshot(null);
      })
      .on(RoomEvent.Disconnected, () => {
        this.activeSpeakers.clear();
        this.rebuildSnapshot(null);
      });

    try {
      await room.connect(session.endpoint_url, session.token);
      this.rebuildSnapshot(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to connect to LiveKit SFU server. Ensure livekit container is running on port 7880.";
      this.room = null;
      this.emit({
        connectionState: "disconnected",
        error: msg,
      });
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    if (this.room) {
      const existing = this.room;
      this.room = null;
      this.activeSpeakers.clear();
      try {
        await existing.disconnect();
      } catch {
        // ignore teardown errors
      }
    }
    this.rebuildSnapshot(null);
  }

  async setMicEnabled(enabled: boolean): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(enabled);
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Microphone access was denied."
      );
    }
  }

  async setCameraEnabled(enabled: boolean): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.localParticipant.setCameraEnabled(enabled);
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Camera access was denied."
      );
    }
  }

  async setScreenShareEnabled(enabled: boolean): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.localParticipant.setScreenShareEnabled(enabled, {
        audio: true,
        contentHint: "detail",
      });
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Screen sharing was cancelled or blocked."
      );
    }
  }
}
