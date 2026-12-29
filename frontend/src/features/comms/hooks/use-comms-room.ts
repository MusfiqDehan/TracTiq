"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest, getWsBaseUrl } from "@/lib/api-client";
import type {
  ActiveCommsStatusRead,
  ChannelType,
  ChatMessageRead,
  MediaSessionRead,
  RaisedHandRead,
} from "@/lib/types";
import { createMediaTransport } from "../transport/factory";
import type { MediaTransportAdapter, TransportSnapshot } from "../transport/types";

interface UseCommsRoomOptions {
  teamId: string;
  channelType: ChannelType;
  meetingId?: string | null;
  enabled?: boolean;
}

const EMPTY_TRANSPORT: TransportSnapshot = {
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

export function useCommsRoom({
  teamId,
  channelType,
  meetingId = null,
  enabled = true,
}: UseCommsRoomOptions) {
  const { user, accessToken, applyLiveFeatures, hasFeature } = useAuth();
  const { pushToast } = useToast();

  const [wsConnected, setWsConnected] = useState(false);
  const [messages, setMessages] = useState<ChatMessageRead[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [hands, setHands] = useState<RaisedHandRead[]>([]);
  const [callParticipantCount, setCallParticipantCount] = useState(0);
  const [activeSession, setActiveSession] = useState<MediaSessionRead | null>(null);
  const [transportState, setTransportState] = useState<TransportSnapshot>(EMPTY_TRANSPORT);
  const [joiningCall, setJoiningCall] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const signalListenersRef = useRef<Set<(frame: Record<string, unknown>) => void>>(
    new Set()
  );
  const pendingSignalQueueRef = useRef<Record<string, unknown>[]>([]);
  const adapterRef = useRef<MediaTransportAdapter | null>(null);
  const unsubAdapterRef = useRef<(() => void) | null>(null);
  const typingTimeoutsRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const roomNameRef = useRef<string | null>(null);

  const chatEnabled = hasFeature("team_chat");
  const audioVideoEnabled = hasFeature("realtime_audio_video");
  const screenShareEnabled = hasFeature("screen_share");

  // 1. Load initial persisted chat messages & active comms status
  useEffect(() => {
    if (!enabled || !teamId || !accessToken) return;
    if (channelType === "meeting" && !meetingId) return;

    let active = true;
    const fetchInitial = async () => {
      try {
        const statusRes = await apiRequest<ActiveCommsStatusRead>(
          `/api/teams/${teamId}/comms/active`
        );
        if (!active) return;
        const count =
          channelType === "meeting"
            ? statusRes.data.meeting_participants
            : statusRes.data.team_huddle_participants;
        setCallParticipantCount(count);
        setHands(statusRes.data.raised_hands);
      } catch {
        // ignore if unauthorized
      }

      if (!chatEnabled) {
        if (active) setMessages([]);
        return;
      }

      if (active) setLoadingMessages(true);
      try {
        const params = new URLSearchParams({ channel_type: channelType, limit: "50" });
        if (channelType === "meeting" && meetingId) {
          params.set("meeting_id", meetingId);
        }
        const res = await apiRequest<ChatMessageRead[]>(
          `/api/teams/${teamId}/chat/messages?${params.toString()}`
        );
        if (active) setMessages(res.data);
      } catch {
        // ignore when feature disabled
      } finally {
        if (active) setLoadingMessages(false);
      }
    };

    void fetchInitial();
    return () => {
      active = false;
    };
  }, [enabled, teamId, accessToken, channelType, meetingId, chatEnabled]);

  const teardownMedia = useCallback(async () => {
    unsubAdapterRef.current?.();
    unsubAdapterRef.current = null;
    if (adapterRef.current) {
      await adapterRef.current.disconnect();
      adapterRef.current = null;
    }
    setActiveSession(null);
    setTransportState(EMPTY_TRANSPORT);
  }, []);

  // 2. Chat & Control Plane WebSocket (/api/ws/teams/{teamId}/comms)
  useEffect(() => {
    if (!enabled || !teamId || !accessToken) return;
    if (channelType === "meeting" && !meetingId) return;

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connectWs = () => {
      if (closed) return;
      const params = new URLSearchParams({
        token: accessToken,
        channel_type: channelType,
      });
      if (channelType === "meeting" && meetingId) {
        params.set("meeting_id", meetingId);
      }
      const url = `${getWsBaseUrl()}/api/ws/teams/${encodeURIComponent(
        teamId
      )}/comms?${params.toString()}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
        // Flush any queued WebRTC signaling frames (e.g. RTC_JOIN fired right before WS open)
        if (pendingSignalQueueRef.current.length > 0) {
          for (const queued of pendingSignalQueueRef.current) {
            ws.send(JSON.stringify(queued));
          }
          pendingSignalQueueRef.current = [];
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as Record<string, unknown>;
          const type = String(msg.type || "");

          if (type.startsWith("RTC_")) {
            for (const handler of signalListenersRef.current) {
              handler(msg);
            }
            return;
          }

          if (type === "COMMS_SNAPSHOT") {
            roomNameRef.current = String(msg.room_name || "");
            setCallParticipantCount(Number(msg.participant_count || 0));
            setHands((msg.hands as RaisedHandRead[]) || []);
            if (msg.features && typeof msg.features === "object") {
              applyLiveFeatures(msg.features as Record<string, boolean>);
            }
          } else if (type === "CHAT_MESSAGE" && msg.message) {
            const incoming = msg.message as ChatMessageRead;
            const matchesChannel =
              incoming.channel_type === channelType &&
              (channelType === "team" || incoming.meeting_id === meetingId);
            if (matchesChannel) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
            }
          } else if (type === "CHAT_MESSAGE_DELETED") {
            const deletedId = String(msg.message_id || "");
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          } else if (type === "CHAT_TYPING") {
            const uid = String(msg.user_id || "");
            const uname = String(msg.user_name || "");
            const isTyping = Boolean(msg.is_typing);
            const matches =
              msg.channel_type === channelType &&
              (channelType === "team" || msg.meeting_id === meetingId);
            if (!matches || !uid || uid === user?.id) return;

            if (typingTimeoutsRef.current[uid]) {
              clearTimeout(typingTimeoutsRef.current[uid]);
            }
            if (isTyping) {
              setTypingUsers((prev) => ({ ...prev, [uid]: uname }));
              typingTimeoutsRef.current[uid] = setTimeout(() => {
                setTypingUsers((prev) => {
                  const copy = { ...prev };
                  delete copy[uid];
                  return copy;
                });
              }, 3000);
            } else {
              setTypingUsers((prev) => {
                const copy = { ...prev };
                delete copy[uid];
                return copy;
              });
            }
          } else if (type === "HAND_QUEUE_UPDATED") {
            if (!roomNameRef.current || msg.room_name === roomNameRef.current) {
              setHands((msg.hands as RaisedHandRead[]) || []);
            }
          } else if (type === "CALL_PRESENCE_UPDATED") {
            if (!roomNameRef.current || msg.room_name === roomNameRef.current) {
              setCallParticipantCount(Number(msg.participant_count || 0));
            }
          } else if (type === "PARTICIPANT_PROMOTED") {
            const targetId = String(msg.target_user_id || "");
            const canPub = Boolean(msg.can_publish);
            if (targetId === user?.id) {
              pushToast({
                title: canPub
                  ? "Promoted to Speaker"
                  : "Returned to listen-only mode",
                description: canPub
                  ? "You can now enable your microphone and camera."
                  : "Your speaking permissions were updated by the moderator.",
                variant: "default",
              });
            }
          } else if (type === "FEATURE_FLAGS_UPDATED" && msg.features) {
            applyLiveFeatures(msg.features as Record<string, boolean>);
          } else if (type === "PLATFORM_FEATURE_UPDATED") {
            const key = String(msg.feature_key || "");
            if (key) {
              applyLiveFeatures({ [key]: Boolean(msg.enabled) });
            }
          } else if (type === "CALL_FORCE_ENDED") {
            void teardownMedia();
            pushToast({
              title: "Call ended by administrator",
              description: String(msg.reason || "Realtime Audio & Video was disabled."),
              variant: "error",
            });
          } else if (type === "SCREEN_SHARE_REVOKED") {
            void adapterRef.current?.setScreenShareEnabled(false);
            pushToast({
              title: "Screen sharing disabled",
              description: String(msg.reason || "Screen sharing was disabled by an admin."),
              variant: "error",
            });
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          const delay = Math.min(4000, 400 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimer = setTimeout(connectWs, delay);
        }
      };
    };

    connectWs();
    return () => {
      closed = true;
      setWsConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      for (const timer of Object.values(typingTimeoutsRef.current)) {
        clearTimeout(timer);
      }
      typingTimeoutsRef.current = {};
    };
  }, [
    enabled,
    teamId,
    accessToken,
    channelType,
    meetingId,
    user?.id,
    applyLiveFeatures,
    pushToast,
    teardownMedia,
  ]);

  useEffect(() => {
    return () => {
      void teardownMedia();
    };
  }, [teardownMedia]);

  // 3. Actions
  const sendMessage = useCallback(
    async (body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      const res = await apiRequest<ChatMessageRead>(
        `/api/teams/${teamId}/chat/messages`,
        {
          method: "POST",
          body: {
            body: trimmed,
            channel_type: channelType,
            meeting_id: channelType === "meeting" ? meetingId : null,
          },
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]
      );
    },
    [teamId, channelType, meetingId]
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      await apiRequest(`/api/teams/${teamId}/chat/messages/${messageId}`, {
        method: "DELETE",
      });
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    },
    [teamId]
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "CHAT_TYPING",
            channel_type: channelType,
            meeting_id: channelType === "meeting" ? meetingId : null,
            is_typing: isTyping,
          })
        );
      }
    },
    [channelType, meetingId]
  );

  const isLocalHandRaised = Boolean(
    user && hands.some((h) => h.user_id === user.id)
  );

  const toggleHandRaise = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: isLocalHandRaised ? "HAND_LOWER" : "HAND_RAISE",
        room_name: roomNameRef.current || activeSession?.room_name || undefined,
      })
    );
  }, [isLocalHandRaised, activeSession?.room_name]);

  const joinCall = useCallback(async () => {
    if (!audioVideoEnabled) {
      pushToast({
        title: "Audio & Video disabled",
        description: "Your administrator has disabled realtime calls.",
        variant: "error",
      });
      return;
    }
    setJoiningCall(true);
    try {
      const res = await apiRequest<MediaSessionRead>(
        `/api/teams/${teamId}/comms/session`,
        {
          method: "POST",
          body: {
            channel_type: channelType,
            meeting_id: channelType === "meeting" ? meetingId : null,
          },
        }
      );
      const session = res.data;
      roomNameRef.current = session.room_name;
      setActiveSession(session);

      const signalBridge = {
        send: (frame: Record<string, unknown>) => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(frame));
          } else {
            pendingSignalQueueRef.current.push(frame);
          }
        },
        subscribe: (handler: (frame: Record<string, unknown>) => void) => {
          signalListenersRef.current.add(handler);
          return () => {
            signalListenersRef.current.delete(handler);
          };
        },
      };

      const adapter = createMediaTransport(session.provider, signalBridge);
      adapterRef.current = adapter;
      unsubAdapterRef.current = adapter.subscribe((snap) => {
        setTransportState(snap);
      });
      await adapter.connect(session);
      pushToast({
        title: session.can_publish ? "Joined live room" : "Joined as Listener (Observer)",
        description: session.can_publish
          ? "Toggle your mic, camera, or screen share whenever ready."
          : "Raise your hand if you'd like the facilitator to promote you to speaker.",
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Could not connect to live media server",
        description: err instanceof Error ? err.message : "Media connection failed",
        variant: "error",
      });
    } finally {
      setJoiningCall(false);
    }
  }, [audioVideoEnabled, teamId, channelType, meetingId, pushToast]);

  const leaveCall = useCallback(async () => {
    await teardownMedia();
    try {
      await apiRequest(`/api/teams/${teamId}/comms/leave`, {
        method: "POST",
        body: {
          channel_type: channelType,
          meeting_id: channelType === "meeting" ? meetingId : null,
        },
      });
    } catch {
      // ignore network error on leave
    }
  }, [teardownMedia, teamId, channelType, meetingId]);

  const toggleMic = useCallback(async () => {
    await adapterRef.current?.setMicEnabled(!transportState.micEnabled);
  }, [transportState.micEnabled]);

  const toggleCamera = useCallback(async () => {
    await adapterRef.current?.setCameraEnabled(!transportState.cameraEnabled);
  }, [transportState.cameraEnabled]);

  const toggleScreenShare = useCallback(async () => {
    if (!screenShareEnabled && !transportState.screenShareEnabled) {
      pushToast({
        title: "Screen sharing disabled",
        description: "Your administrator has disabled screen sharing.",
        variant: "error",
      });
      return;
    }
    await adapterRef.current?.setScreenShareEnabled(!transportState.screenShareEnabled);
  }, [screenShareEnabled, transportState.screenShareEnabled, pushToast]);

  const promoteParticipant = useCallback(
    async (targetUserId: string, canPublish: boolean) => {
      await apiRequest(`/api/teams/${teamId}/comms/moderation/promote`, {
        method: "POST",
        body: {
          channel_type: channelType,
          meeting_id: channelType === "meeting" ? meetingId : null,
          target_user_id: targetUserId,
          can_publish: canPublish,
        },
      });
      pushToast({
        title: canPublish ? "Promoted to Speaker" : "Returned to Listener",
        variant: "success",
      });
    },
    [teamId, channelType, meetingId, pushToast]
  );

  const muteParticipant = useCallback(
    async (targetUserId: string) => {
      await apiRequest(`/api/teams/${teamId}/comms/moderation/mute`, {
        method: "POST",
        body: {
          channel_type: channelType,
          meeting_id: channelType === "meeting" ? meetingId : null,
          target_user_id: targetUserId,
          mute_all: false,
        },
      });
      pushToast({ title: "Participant muted", variant: "default" });
    },
    [teamId, channelType, meetingId, pushToast]
  );

  const muteAll = useCallback(async () => {
    await apiRequest(`/api/teams/${teamId}/comms/moderation/mute`, {
      method: "POST",
      body: {
        channel_type: channelType,
        meeting_id: channelType === "meeting" ? meetingId : null,
        mute_all: true,
      },
    });
    pushToast({ title: "Muted all participants", variant: "default" });
  }, [teamId, channelType, meetingId, pushToast]);

  const inCall =
    transportState.connectionState === "connected" ||
    transportState.connectionState === "reconnecting";

  return {
    wsConnected,
    chatEnabled,
    audioVideoEnabled,
    screenShareEnabled,
    messages,
    loadingMessages,
    typingUsers: Object.values(typingUsers),
    hands,
    isLocalHandRaised,
    callParticipantCount,
    activeSession,
    transportState,
    inCall,
    joiningCall,
    sendMessage,
    deleteMessage,
    sendTyping,
    toggleHandRaise,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    promoteParticipant,
    muteParticipant,
    muteAll,
  };
}
