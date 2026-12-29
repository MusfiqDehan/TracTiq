import type { MediaSessionRead } from "@/lib/types";
import type {
  AttachableTrack,
  MediaTransportAdapter,
  ParticipantView,
  SignalBridge,
  TransportListener,
  TransportSnapshot,
} from "./types";

interface RemotePeerMeta {
  identity: string;
  name: string;
  role: string;
  is_moderator: boolean;
  can_publish: boolean;
  can_screen_share: boolean;
  mic_enabled: boolean;
  camera_enabled: boolean;
  screen_sharing: boolean;
}

interface PeerConnectionEntry {
  meta: RemotePeerMeta;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  audioStream: MediaStream | null;
  videoStreams: MediaStream[];
  senders: Map<string, RTCRtpSender>;
}

function makeStreamAttachable(sid: string, stream: MediaStream): AttachableTrack {
  return {
    sid,
    attach: (el?: HTMLMediaElement) => {
      const target = el ?? document.createElement("video");
      if (target.srcObject !== stream) {
        target.srcObject = stream;
      }
      target.play().catch(() => {
        // autoplay may require user gesture on some browsers
      });
      return target;
    },
    detach: (el?: HTMLMediaElement) => {
      if (el && el.srcObject === stream) {
        el.srcObject = null;
        return [el];
      }
      return [];
    },
  };
}

/**
 * Native browser-to-browser WebRTC Mesh transport over TracTiq's FastAPI WebSocket.
 * Works out-of-the-box on localhost (Firefox, Chrome, Edge, Safari) with zero external SFU.
 */
export class LocalWebRTCAdapter implements MediaTransportAdapter {
  readonly provider = "local_webrtc" as const;

  private signal: SignalBridge | null;
  private unsubSignal: (() => void) | null = null;
  private listeners = new Set<TransportListener>();

  private session: MediaSessionRead | null = null;
  private iceServers: RTCIceServer[] = [];
  private peers = new Map<string, PeerConnectionEntry>();

  private localAudioTrack: MediaStreamTrack | null = null;
  private localCameraTrack: MediaStreamTrack | null = null;
  private localCameraStream: MediaStream | null = null;
  private localScreenTrack: MediaStreamTrack | null = null;
  private localScreenStream: MediaStream | null = null;

  private snapshot: TransportSnapshot = {
    provider: "local_webrtc",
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

  constructor(signal?: SignalBridge) {
    this.signal = signal ?? null;
  }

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
    const sess = this.session;
    if (!sess) {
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

    const role = String(sess.extra?.role || "team_member");
    const localView: ParticipantView = {
      identity: sess.participant_identity,
      name: sess.participant_name,
      role,
      isLocal: true,
      isModerator: sess.is_moderator,
      canPublish: this.snapshot.localCanPublish,
      isSpeaking: false,
      micEnabled: Boolean(this.localAudioTrack && this.localAudioTrack.enabled),
      cameraEnabled: Boolean(this.localCameraTrack && this.localCameraTrack.enabled),
      screenShareEnabled: Boolean(this.localScreenTrack && this.localScreenTrack.enabled),
      connectionQuality: "excellent",
      cameraTrack:
        this.localCameraStream && this.localCameraTrack
          ? makeStreamAttachable(`local-cam-${this.localCameraTrack.id}`, this.localCameraStream)
          : null,
      screenTrack:
        this.localScreenStream && this.localScreenTrack
          ? makeStreamAttachable(`local-scr-${this.localScreenTrack.id}`, this.localScreenStream)
          : null,
      audioTrack: null,
    };

    const remoteViews: ParticipantView[] = Array.from(this.peers.values()).map((entry) => {
      const { meta, videoStreams, audioStream } = entry;
      let camStream: MediaStream | null = null;
      let scrStream: MediaStream | null = null;

      if (videoStreams.length >= 2) {
        camStream = videoStreams[0];
        scrStream = videoStreams[videoStreams.length - 1];
      } else if (videoStreams.length === 1) {
        if (meta.screen_sharing && !meta.camera_enabled) {
          scrStream = videoStreams[0];
        } else {
          camStream = videoStreams[0];
        }
      }

      return {
        identity: meta.identity,
        name: meta.name,
        role: meta.role,
        isLocal: false,
        isModerator: meta.is_moderator,
        canPublish: meta.can_publish,
        isSpeaking: false,
        micEnabled: meta.mic_enabled,
        cameraEnabled: meta.camera_enabled && Boolean(camStream),
        screenShareEnabled: meta.screen_sharing && Boolean(scrStream),
        connectionQuality:
          entry.pc.connectionState === "connected"
            ? "excellent"
            : entry.pc.connectionState === "connecting"
              ? "good"
              : "unknown",
        cameraTrack: camStream
          ? makeStreamAttachable(`cam-${meta.identity}-${camStream.id}`, camStream)
          : null,
        screenTrack: scrStream
          ? makeStreamAttachable(`scr-${meta.identity}-${scrStream.id}`, scrStream)
          : null,
        audioTrack: audioStream
          ? makeStreamAttachable(`aud-${meta.identity}-${audioStream.id}`, audioStream)
          : null,
      };
    });

    this.emit({
      connectionState: "connected",
      participants: [localView, ...remoteViews],
      micEnabled: localView.micEnabled,
      cameraEnabled: localView.cameraEnabled,
      screenShareEnabled: localView.screenShareEnabled,
      error,
    });
  }

  private broadcastLocalMediaState(): void {
    if (!this.session || !this.signal) return;
    this.signal.send({
      type: "RTC_MEDIA_STATE",
      room_name: this.session.room_name,
      mic_enabled: Boolean(this.localAudioTrack && this.localAudioTrack.enabled),
      camera_enabled: Boolean(this.localCameraTrack && this.localCameraTrack.enabled),
      screen_sharing: Boolean(this.localScreenTrack && this.localScreenTrack.enabled),
    });
  }

  private createPeerConnection(meta: RemotePeerMeta): PeerConnectionEntry {
    const existing = this.peers.get(meta.identity);
    if (existing) {
      existing.meta = meta;
      return existing;
    }

    const sess = this.session!;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const polite = sess.participant_identity < meta.identity;

    const entry: PeerConnectionEntry = {
      meta,
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [],
      audioStream: null,
      videoStreams: [],
      senders: new Map(),
    };
    this.peers.set(meta.identity, entry);

    pc.onicecandidate = (evt) => {
      if (evt.candidate && this.session && this.signal) {
        this.signal.send({
          type: "RTC_ICE_CANDIDATE",
          room_name: this.session.room_name,
          target_identity: meta.identity,
          payload: evt.candidate.toJSON(),
        });
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!this.session || !this.signal) return;
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.signal.send({
            type: "RTC_OFFER",
            room_name: this.session.room_name,
            target_identity: meta.identity,
            payload: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          });
        }
      } catch {
        // negotiation race will retry automatically
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.ontrack = (evt) => {
      const stream = evt.streams[0] || new MediaStream([evt.track]);
      if (evt.track.kind === "audio") {
        entry.audioStream = stream;
      } else if (evt.track.kind === "video") {
        if (!entry.videoStreams.some((s) => s.id === stream.id)) {
          entry.videoStreams = [...entry.videoStreams, stream];
        }
      }
      evt.track.onended = () => {
        if (evt.track.kind === "video") {
          entry.videoStreams = entry.videoStreams.filter((s) => s.id !== stream.id);
        } else if (evt.track.kind === "audio") {
          entry.audioStream = null;
        }
        this.rebuildSnapshot(null);
      };
      evt.track.onmute = () => this.rebuildSnapshot(null);
      evt.track.onunmute = () => this.rebuildSnapshot(null);
      this.rebuildSnapshot(null);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        pc.restartIce();
      }
      this.rebuildSnapshot(null);
    };

    // Attach any already-active local tracks to this new peer
    this.syncLocalTracksToPeer(entry);
    return entry;
  }

  private syncLocalTracksToPeer(entry: PeerConnectionEntry): void {
    const syncOne = (key: string, track: MediaStreamTrack | null, stream: MediaStream | null) => {
      const existingSender = entry.senders.get(key);
      if (track && stream) {
        if (!existingSender) {
          const sender = entry.pc.addTrack(track, stream);
          entry.senders.set(key, sender);
        } else if (existingSender.track !== track) {
          void existingSender.replaceTrack(track);
        }
      } else if (existingSender) {
        try {
          entry.pc.removeTrack(existingSender);
        } catch {
          // ignore if pc already closed
        }
        entry.senders.delete(key);
      }
    };

    const audioStream = this.localAudioTrack
      ? this.localCameraStream || new MediaStream([this.localAudioTrack])
      : null;
    syncOne("audio", this.localAudioTrack, audioStream);
    syncOne("camera", this.localCameraTrack, this.localCameraStream);
    syncOne("screen", this.localScreenTrack, this.localScreenStream);
  }

  private syncAllPeers(): void {
    for (const entry of this.peers.values()) {
      this.syncLocalTracksToPeer(entry);
    }
  }

  private removePeer(identity: string): void {
    const entry = this.peers.get(identity);
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {
      // ignore close errors
    }
    this.peers.delete(identity);
    this.rebuildSnapshot(null);
  }

  private async handleSignalFrame(frame: Record<string, unknown>): Promise<void> {
    if (!this.session) return;
    if (frame.room_name && frame.room_name !== this.session.room_name) return;

    const type = String(frame.type || "");

    if (type === "RTC_PEERS") {
      const list = (frame.peers as RemotePeerMeta[]) || [];
      for (const peerMeta of list) {
        if (peerMeta.identity !== this.session.participant_identity) {
          this.createPeerConnection(peerMeta);
        }
      }
      this.rebuildSnapshot(null);
      return;
    }

    if (type === "RTC_PEER_JOINED" && frame.peer) {
      const peerMeta = frame.peer as RemotePeerMeta;
      if (peerMeta.identity !== this.session.participant_identity) {
        this.createPeerConnection(peerMeta);
        this.rebuildSnapshot(null);
      }
      return;
    }

    if (type === "RTC_PEER_LEFT") {
      const id = String(frame.identity || "");
      if (id) this.removePeer(id);
      return;
    }

    if (type === "RTC_PEER_MEDIA_STATE" && frame.peer) {
      const peerMeta = frame.peer as RemotePeerMeta;
      if (peerMeta.identity === this.session.participant_identity) {
        // Local permission changed live (e.g. Observer promoted/demoted by Facilitator)
        this.emit({
          localCanPublish: peerMeta.can_publish,
          localCanScreenShare: peerMeta.can_screen_share,
        });
        if (!peerMeta.can_publish) {
          await this.setMicEnabled(false);
          await this.setCameraEnabled(false);
          await this.setScreenShareEnabled(false);
        }
        this.rebuildSnapshot(null);
      } else {
        const entry = this.peers.get(peerMeta.identity);
        if (entry) {
          entry.meta = peerMeta;
          if (!peerMeta.camera_enabled && !peerMeta.screen_sharing) {
            entry.videoStreams = [];
          }
          this.rebuildSnapshot(null);
        }
      }
      return;
    }

    if (type === "RTC_FORCE_MUTE") {
      const sources = (frame.sources as string[]) || ["microphone"];
      if (sources.includes("microphone")) await this.setMicEnabled(false);
      if (sources.includes("camera")) await this.setCameraEnabled(false);
      if (sources.includes("screen_share")) await this.setScreenShareEnabled(false);
      return;
    }

    if (type === "RTC_OFFER" || type === "RTC_ANSWER") {
      const fromId = String(frame.from_identity || "");
      const desc = frame.payload as RTCSessionDescriptionInit | undefined;
      if (!fromId || !desc) return;

      const entry =
        this.peers.get(fromId) ||
        this.createPeerConnection({
          identity: fromId,
          name: String(frame.from_name || fromId),
          role: "team_member",
          is_moderator: false,
          can_publish: true,
          can_screen_share: true,
          mic_enabled: false,
          camera_enabled: false,
          screen_sharing: false,
        });

      const { pc } = entry;
      const offerCollision =
        desc.type === "offer" && (entry.makingOffer || pc.signalingState !== "stable");
      entry.ignoreOffer = !entry.polite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        await pc.setRemoteDescription(desc);
        for (const cand of entry.pendingCandidates) {
          await pc.addIceCandidate(cand).catch(() => {});
        }
        entry.pendingCandidates = [];

        if (desc.type === "offer" && this.signal) {
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.signal.send({
              type: "RTC_ANSWER",
              room_name: this.session.room_name,
              target_identity: fromId,
              payload: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              },
            });
          }
        }
      } catch {
        // ignore transient SDP race
      }
      return;
    }

    if (type === "RTC_ICE_CANDIDATE") {
      const fromId = String(frame.from_identity || "");
      const candidate = frame.payload as RTCIceCandidateInit | undefined;
      const entry = this.peers.get(fromId);
      if (!entry || !candidate) return;
      if (!entry.pc.remoteDescription) {
        entry.pendingCandidates.push(candidate);
        return;
      }
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        if (!entry.ignoreOffer) {
          // ignore late ICE candidates
        }
      }
    }
  }

  async connect(session: MediaSessionRead): Promise<void> {
    await this.disconnect();
    this.session = session;
    const rawIce = session.extra?.ice_servers;
    this.iceServers = Array.isArray(rawIce) ? (rawIce as RTCIceServer[]) : [];

    this.emit({
      connectionState: "connecting",
      localCanPublish: session.can_publish,
      localCanScreenShare: session.can_screen_share,
      error: null,
    });

    if (this.signal) {
      this.unsubSignal = this.signal.subscribe((frame) => {
        void this.handleSignalFrame(frame);
      });
      this.signal.send({
        type: "RTC_JOIN",
        room_name: session.room_name,
        is_moderator: session.is_moderator,
      });
    }

    this.rebuildSnapshot(null);
  }

  async disconnect(): Promise<void> {
    if (this.session && this.signal) {
      this.signal.send({
        type: "RTC_LEAVE",
        room_name: this.session.room_name,
      });
    }
    this.unsubSignal?.();
    this.unsubSignal = null;

    for (const entry of this.peers.values()) {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();

    for (const track of [
      this.localAudioTrack,
      this.localCameraTrack,
      this.localScreenTrack,
    ]) {
      track?.stop();
    }
    this.localAudioTrack = null;
    this.localCameraTrack = null;
    this.localCameraStream = null;
    this.localScreenTrack = null;
    this.localScreenStream = null;
    this.session = null;
    this.rebuildSnapshot(null);
  }

  async setMicEnabled(enabled: boolean): Promise<void> {
    if (!this.session) return;
    if (enabled && !this.snapshot.localCanPublish) return;

    if (!enabled) {
      if (this.localAudioTrack) {
        this.localAudioTrack.stop();
        this.localAudioTrack = null;
      }
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.rebuildSnapshot(
        "Microphone requires a secure browser context (localhost or HTTPS)."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.localAudioTrack = stream.getAudioTracks()[0] ?? null;
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Microphone permission was denied."
      );
    }
  }

  async setCameraEnabled(enabled: boolean): Promise<void> {
    if (!this.session) return;
    if (enabled && !this.snapshot.localCanPublish) return;

    if (!enabled) {
      if (this.localCameraTrack) {
        this.localCameraTrack.stop();
        this.localCameraTrack = null;
      }
      this.localCameraStream = null;
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.rebuildSnapshot(
        "Camera requires a secure browser context (localhost or HTTPS)."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      this.localCameraTrack = stream.getVideoTracks()[0] ?? null;
      this.localCameraStream = stream;
      if (this.localCameraTrack) {
        this.localCameraTrack.onended = () => {
          void this.setCameraEnabled(false);
        };
      }
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Camera permission was denied."
      );
    }
  }

  async setScreenShareEnabled(enabled: boolean): Promise<void> {
    if (!this.session) return;
    if (enabled && !this.snapshot.localCanScreenShare) return;

    if (!enabled) {
      if (this.localScreenTrack) {
        this.localScreenTrack.stop();
        this.localScreenTrack = null;
      }
      this.localScreenStream = null;
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      this.rebuildSnapshot("Screen sharing is not supported in this browser context.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      this.localScreenTrack = stream.getVideoTracks()[0] ?? null;
      this.localScreenStream = stream;
      if (this.localScreenTrack) {
        this.localScreenTrack.onended = () => {
          void this.setScreenShareEnabled(false);
        };
      }
      this.syncAllPeers();
      this.broadcastLocalMediaState();
      this.rebuildSnapshot(null);
    } catch (err) {
      this.rebuildSnapshot(
        err instanceof Error ? err.message : "Screen sharing was cancelled or denied."
      );
    }
  }
}
