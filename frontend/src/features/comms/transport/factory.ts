import type { MediaProviderType } from "@/lib/types";
import { CloudflareRealtimeAdapter } from "./cloudflare-realtime-adapter";
import { LiveKitTransportAdapter } from "./livekit-adapter";
import { LocalWebRTCAdapter } from "./local-webrtc-adapter";
import type { MediaTransportAdapter, SignalBridge } from "./types";

export function createMediaTransport(
  provider: MediaProviderType,
  signal?: SignalBridge
): MediaTransportAdapter {
  if (provider === "local_webrtc") {
    return new LocalWebRTCAdapter(signal);
  }
  if (provider === "cloudflare_realtime") {
    return new CloudflareRealtimeAdapter();
  }
  return new LiveKitTransportAdapter();
}
