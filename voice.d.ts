// From /_revision/voice.d.ts, version ecd7676c.
// The types of /_revision/voice.js. Keep this file beside peer.d.ts, and in tsconfig.json:
//   "paths": { "/_revision/voice.js": ["./voice.d.ts"] }

import type { Peer } from "/_revision/peer.js";

type Handler = (...args: any[]) => void;

/** A group call: this page's microphone, and each other player's audio. */
export declare class VoiceCall {
  /** This page's id: its own "speaking" events carry it. */
  readonly id: string;
  /** The ids in the call, connected or not. */
  readonly ids: string[];
  readonly muted: boolean;
  /** Whether the device paused the microphone, as a phone does when the page is hidden. */
  readonly paused: boolean;
  readonly left: boolean;
  /** A player connected, and is heard; or no longer. */
  on(type: "joined" | "left", handler: (id: string) => void): this;
  /** A player, or this page, started or stopped speaking. */
  on(type: "speaking", handler: (id: string, speaking: boolean) => void): this;
  /** No route between the two networks: they can't hear each other. It keeps trying. */
  on(type: "unreachable", handler: (id: string) => void): this;
  on(type: "paused" | "resumed", handler: () => void): this;
  on(type: string, handler: Handler): this;
  off(type: string, handler: Handler): this;
  once(type: string, handler: Handler): this;
  connected(id: string): boolean;
  /** How loud a player, or this page, is now, from 0 to 1. */
  level(id: string): number;
  mute(on?: boolean): void;
  add(id: string): void;
  remove(id: string): void;
  /** Ends every player's call and stops the microphone. */
  leave(): void;
}

export interface JoinOptions {
  /** The other players' peer ids: only their calls are answered. */
  with?: string[];
  /** More for getUserMedia's audio; echo cancellation, noise suppression and gain control are on. */
  audio?: MediaTrackConstraints;
}

/** Joins, asking for the microphone: call it from a tap. Rejects if the microphone isn't allowed. */
export declare function join(peer: Peer, options?: JoinOptions): Promise<VoiceCall>;
export declare const voice: { join: typeof join };
export default voice;
