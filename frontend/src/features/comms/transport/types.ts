import type { MediaProviderType, MediaSessionRead } from "@/lib/types";

export interface AttachableTrack {
  sid: string;
  attach: (element?: HTMLMediaElement) => HTMLMediaElement;
  detach: (element?: HTMLMediaElement) => HTMLMediaElement[];
}

export interface ParticipantView {
  identity: string;
  name: string;
  role: string;
  isLocal: boolean;
  isModerator: boolean;
  canPublish: boolean;
  isSpeaking: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  connectionQuality: "excellent" | "good" | "poor" | "unknown";
  cameraTrack: AttachableTrack | null;
  screenTrack: AttachableTrack | null;
  audioTrack: AttachableTrack | null;
}

export type TransportConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

export interface TransportSnapshot {
  provider: MediaProviderType;
  connectionState: TransportConnectionState;
  participants: ParticipantView[];
  activeSpeakerIds: string[];
  localCanPublish: boolean;
  localCanScreenShare: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  error: string | null;
}

export type TransportListener = (snapshot: TransportSnapshot) => void;

export interface SignalBridge {
  send: (frame: Record<string, unknown>) => void;
  subscribe: (handler: (frame: Record<string, unknown>) => void) => () => void;
}

export interface MediaTransportAdapter {
  readonly provider: MediaProviderType;
  connect(session: MediaSessionRead): Promise<void>;
  disconnect(): Promise<void>;
  setMicEnabled(enabled: boolean): Promise<void>;
  setCameraEnabled(enabled: boolean): Promise<void>;
  setScreenShareEnabled(enabled: boolean): Promise<void>;
  getSnapshot(): TransportSnapshot;
  subscribe(listener: TransportListener): () => void;
}
