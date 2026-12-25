// From /_revision/peer.d.ts, version 0c154fda.
// The types of /_revision/peer.js. Keep this file in the project, and point
// TypeScript at it in tsconfig.json:
//   "paths": { "/_revision/peer.js": ["./peer.d.ts"] }

type Handler = (...args: any[]) => void;

/** What went wrong: `error.type` says which. */
export interface PeerError extends Error {
  type: "peer-unavailable" | "unavailable-id" | "connection-failed" | "server-error" | "not-open-yet";
}

/** A connection to one other page, for data. */
export declare class DataConnection {
  readonly type: "data";
  /** The other page's id. */
  readonly peer: string;
  readonly label: string;
  readonly metadata: unknown;
  readonly connectionId: string;
  /** Whether data can be sent. */
  readonly open: boolean;
  on(type: "open" | "close", handler: () => void): this;
  on(type: "data", handler: (data: unknown) => void): this;
  on(type: "error", handler: (error: PeerError | Error) => void): this;
  on(type: string, handler: Handler): this;
  off(type: string, handler: Handler): this;
  once(type: string, handler: Handler): this;
  /** Objects and strings go as JSON; an ArrayBuffer, typed array or Blob as bytes. */
  send(data: unknown): void;
  close(): void;
}

/** A call with one other page, for audio only: a stream's video is left out. */
export declare class MediaConnection {
  readonly type: "media";
  /** The other page's id. */
  readonly peer: string;
  readonly metadata: unknown;
  readonly connectionId: string;
  /** Whether the two pages are connected. */
  readonly open: boolean;
  readonly localStream: MediaStream | null;
  readonly remoteStream: MediaStream | null;
  /** The other page's audio, once the call is answered. */
  on(type: "stream", handler: (remote: MediaStream) => void): this;
  /** Connected; not in PeerJS. */
  on(type: "open" | "close", handler: () => void): this;
  on(type: "error", handler: (error: PeerError | Error) => void): this;
  on(type: string, handler: Handler): this;
  off(type: string, handler: Handler): this;
  once(type: string, handler: Handler): this;
  /** Takes the call, sending the audio of `stream`, or only hearing without one. */
  answer(stream?: MediaStream | null): Promise<void>;
  /** Sends `track` in place of the audio sent now. */
  replaceTrack(track: MediaStreamTrack | null): Promise<void>;
  /** Ends the call, or declines it. Doesn't stop the microphone. */
  close(): void;
}

export interface PeerOptions {
  iceServers?: RTCIceServer[];
}

/** This page, as others can reach it. */
export declare class Peer {
  constructor(id?: string, options?: PeerOptions);
  constructor(options?: PeerOptions);
  /** This page's id, once it's open. */
  readonly id: string | null;
  readonly open: boolean;
  readonly disconnected: boolean;
  readonly destroyed: boolean;
  /** Connections by the other page's id. */
  readonly connections: Record<string, Array<DataConnection | MediaConnection>>;
  on(type: "open", handler: (id: string) => void): this;
  on(type: "connection", handler: (conn: DataConnection) => void): this;
  on(type: "call", handler: (call: MediaConnection) => void): this;
  on(type: "disconnected", handler: (id: string | null) => void): this;
  /** Back with its id after a "disconnected". */
  on(type: "reconnected", handler: (id: string) => void): this;
  on(type: "close", handler: () => void): this;
  on(type: "error", handler: (error: PeerError) => void): this;
  on(type: string, handler: Handler): this;
  off(type: string, handler: Handler): this;
  once(type: string, handler: Handler): this;
  connect(id: string, options?: { label?: string; metadata?: unknown }): DataConnection;
  /** Calls page `id` with the audio of `stream`, or none, only to hear. */
  call(id: string, stream: MediaStream | null, options?: { metadata?: unknown }): MediaConnection;
  /** Leaves the server, keeping open connections; reconnect() comes back with the same id. */
  disconnect(): void;
  reconnect(): void;
  /** Closes every connection, and lets the id go at once. */
  destroy(): void;
}

export default Peer;
