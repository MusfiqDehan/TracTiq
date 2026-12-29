import type { MediaSessionRead } from "@/lib/types";
import type {
  MediaTransportAdapter,
  TransportListener,
  TransportSnapshot,
} from "./types";

/**
 * Scaffold adapter for Cloudflare Realtime (Calls / RealtimeKit SFU).
 * Wire Cloudflare RealtimeKit WebRTC client here when MEDIA_PROVIDER=cloudflare_realtime
 * is enabled on the backend; all TracTiq UI components work without modification.
 */
export class CloudflareRealtimeAdapter implements MediaTransportAdapter {
  readonly provider = "cloudflare_realtime" as const;

  private listeners = new Set<TransportListener>();
  private snapshot: TransportSnapshot = {
    provider: "cloudflare_realtime",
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

  private emit(partial: Partial<TransportSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  async connect(_session: MediaSessionRead): Promise<void> {
    void _session;
    const msg =
      "Cloudflare Realtime adapter is scaffolded. Configure Cloudflare RealtimeKit credentials & SDK wiring to activate.";
    this.emit({ connectionState: "disconnected", error: msg });
    throw new Error(msg);
  }

  async disconnect(): Promise<void> {
    this.emit({ connectionState: "disconnected", participants: [] });
  }

  async setMicEnabled(): Promise<void> {
    return;
  }

  async setCameraEnabled(): Promise<void> {
    return;
  }

  async setScreenShareEnabled(): Promise<void> {
    return;
  }
}
