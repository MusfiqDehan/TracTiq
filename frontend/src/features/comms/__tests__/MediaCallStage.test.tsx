import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MediaCallStage } from "@/features/comms/components/MediaCallStage";
import type { ParticipantView, TransportSnapshot } from "@/features/comms/transport/types";

function makeParticipant(idx: number, overrides: Partial<ParticipantView> = {}): ParticipantView {
  return {
    identity: `u${idx}`,
    name: `Member ${idx}`,
    role: "team_member",
    isLocal: idx === 1,
    isModerator: idx === 1,
    canPublish: true,
    isSpeaking: false,
    micEnabled: true,
    cameraEnabled: false,
    screenShareEnabled: false,
    connectionQuality: "excellent",
    cameraTrack: null,
    screenTrack: null,
    audioTrack: null,
    ...overrides,
  };
}

describe("MediaCallStage large-room & role-gated controls", () => {
  it("hides mic/cam/screen controls for listen-only Observers while showing Raise Hand", () => {
    const transport: TransportSnapshot = {
      provider: "livekit",
      connectionState: "connected",
      participants: [
        makeParticipant(5, {
          identity: "u5",
          name: "Ellis Evans",
          role: "observer",
          isLocal: true,
          isModerator: false,
          canPublish: false,
        }),
      ],
      activeSpeakerIds: [],
      localCanPublish: false,
      localCanScreenShare: false,
      micEnabled: false,
      cameraEnabled: false,
      screenShareEnabled: false,
      error: null,
    };

    const onRaiseHand = vi.fn();
    render(
      <MediaCallStage
        title="Leadership L10 Live Room"
        transport={transport}
        inCall
        joiningCall={false}
        participantCount={1}
        isModerator={false}
        screenShareAllowed
        hands={[]}
        isLocalHandRaised={false}
        onJoin={vi.fn()}
        onLeave={vi.fn()}
        onToggleMic={vi.fn()}
        onToggleCamera={vi.fn()}
        onToggleScreenShare={vi.fn()}
        onToggleHandRaise={onRaiseHand}
        onPromote={vi.fn(async () => {})}
        onMuteUser={vi.fn(async () => {})}
        onMuteAll={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText(/Listen-Only \(Observer\)/i)).toBeInTheDocument();
    expect(screen.queryByTestId("call-toggle-mic")).toBeNull();
    expect(screen.queryByTestId("call-toggle-screen")).toBeNull();

    fireEvent.click(screen.getByTestId("call-raise-hand"));
    expect(onRaiseHand).toHaveBeenCalledTimes(1);
  });

  it("paginates 14 participants cleanly and hides screen share when disabled by admin", () => {
    const participants = Array.from({ length: 14 }, (_, i) => makeParticipant(i + 1));
    const transport: TransportSnapshot = {
      provider: "livekit",
      connectionState: "connected",
      participants,
      activeSpeakerIds: [],
      localCanPublish: true,
      localCanScreenShare: true,
      micEnabled: true,
      cameraEnabled: false,
      screenShareEnabled: false,
      error: null,
    };

    render(
      <MediaCallStage
        title="Town Hall Room"
        transport={transport}
        inCall
        joiningCall={false}
        participantCount={14}
        isModerator
        screenShareAllowed={false}
        hands={[]}
        isLocalHandRaised={false}
        onJoin={vi.fn()}
        onLeave={vi.fn()}
        onToggleMic={vi.fn()}
        onToggleCamera={vi.fn()}
        onToggleScreenShare={vi.fn()}
        onToggleHandRaise={vi.fn()}
        onPromote={vi.fn(async () => {})}
        onMuteUser={vi.fn(async () => {})}
        onMuteAll={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText("1/3")).toBeInTheDocument();
    expect(screen.getByTestId("call-toggle-mic")).toBeInTheDocument();
    expect(screen.queryByTestId("call-toggle-screen")).toBeNull();
  });
});
