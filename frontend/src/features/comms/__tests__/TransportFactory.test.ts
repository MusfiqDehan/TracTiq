import { describe, expect, it } from "vitest";
import { createMediaTransport } from "@/features/comms/transport/factory";

describe("Pluggable MediaTransport factory (local_webrtc, livekit, cloudflare_realtime)", () => {
  it("instantiates LocalWebRTCAdapter for local_webrtc provider", () => {
    const adapter = createMediaTransport("local_webrtc");
    expect(adapter.provider).toBe("local_webrtc");
    expect(adapter.getSnapshot().connectionState).toBe("disconnected");
  });

  it("instantiates LiveKitTransportAdapter for livekit provider", () => {
    const adapter = createMediaTransport("livekit");
    expect(adapter.provider).toBe("livekit");
    expect(adapter.getSnapshot().connectionState).toBe("disconnected");
  });

  it("instantiates CloudflareRealtimeAdapter scaffold for cloudflare_realtime provider", () => {
    const adapter = createMediaTransport("cloudflare_realtime");
    expect(adapter.provider).toBe("cloudflare_realtime");
    expect(adapter.getSnapshot().connectionState).toBe("disconnected");
  });
});
