export enum AudioFormat {
  PCM_S16LE = "pcm_s16le",
  OGG_OPUS = "ogg_opus",
}

export interface LiveKitEgressConfig {
  url: string;
  apiToken?: string;
  /** @deprecated Prefer apiToken. */
  apiKey?: string;
  /** @deprecated Prefer apiToken. */
  apiSecret?: string;
  roomName: string;
  publisherId: string;
  extraAttributes?: Record<string, string>;
  idleTimeout?: number;
}

export interface AgoraEgressConfig {
  channelName: string;
  token?: string;
  uid?: number;
  publisherId?: string;
}

export interface TRTCEgressConfig {
  sdkAppId: number;
  userId: string;
  userSig: string;
  /** Set exactly one nonzero roomId or nonempty strRoomId. */
  roomId?: number;
  strRoomId?: string;
  /** 20: anchor, 21: audience. */
  role?: 20 | 21;
  streamId?: string;
  userDefineRecordId?: string;
  privateMapKey?: string;
  businessInfo?: string;
  /** 0: VideoCall, 1: Live, 2: AudioCall, 3: VoiceChatRoom. */
  scene?: 0 | 1 | 2 | 3;
}

export interface OggOpusEncoderConfig {
  /** Defaults to 20 ms. Input is mono, signed 16-bit little-endian PCM. */
  frameDurationMs?: 10 | 20 | 40 | 60;
  /** Defaults to voip. */
  application?: "voip" | "audio" | "restricted_lowdelay";
}

export type Model = "prism" | "spectrum";
export type SpectrumTransport =
  | {
      type: "livekit";
      url: string;
      token: string;
      idleTimeout?: number;
      agentIdentity?: string;
      extraAttributes?: Record<string, string>;
    }
  | { type: "agora"; channelName: string; token: string; uid: number }
  | ({ type: "trtc" } & TRTCEgressConfig);

function normalizeTRTC<T extends TRTCEgressConfig>(options: T): Readonly<T> {
  const { sdkAppId, userId, userSig, roomId, strRoomId, role, scene } = options;
  if (!Number.isInteger(sdkAppId) || sdkAppId <= 0 || sdkAppId > 0xffffffff)
    throw new TypeError("TRTC requires a nonzero uint32 sdkAppId");
  if (typeof userId !== "string" || !userId.trim())
    throw new TypeError("TRTC requires a nonblank userId");
  if (typeof userSig !== "string" || !userSig.trim())
    throw new TypeError("TRTC requires a nonblank userSig");
  if (
    roomId !== undefined &&
    (!Number.isInteger(roomId) || roomId < 0 || roomId > 0xffffffff)
  )
    throw new TypeError("TRTC roomId must be a uint32");
  for (const key of [
    "strRoomId",
    "streamId",
    "userDefineRecordId",
    "privateMapKey",
    "businessInfo",
  ] as const) {
    if (options[key] !== undefined && typeof options[key] !== "string")
      throw new TypeError(`TRTC ${key} must be a string`);
  }
  if (Boolean(roomId) === Boolean(strRoomId))
    throw new TypeError(
      "TRTC requires exactly one nonzero roomId or nonempty strRoomId",
    );
  if (role !== undefined && role !== 20 && role !== 21)
    throw new TypeError("TRTC role must be 20 or 21");
  if (scene !== undefined && ![0, 1, 2, 3].includes(scene))
    throw new TypeError("TRTC scene must be 0, 1, 2 or 3");
  return Object.freeze({ ...options });
}

function normalizeTransport(transport: SpectrumTransport): SpectrumTransport {
  switch (transport.type) {
    case "livekit": {
      const url = new URL(transport.url);
      if (
        !["ws:", "wss:", "http:", "https:"].includes(url.protocol) ||
        !url.hostname ||
        /\s/.test(transport.url) ||
        (transport.agentIdentity !== undefined &&
          typeof transport.agentIdentity !== "string") ||
        typeof transport.token !== "string" ||
        !transport.token ||
        (transport.idleTimeout !== undefined &&
          (!Number.isInteger(transport.idleTimeout) ||
            transport.idleTimeout < 0 ||
            transport.idleTimeout > 2147483647)) ||
        Object.values(transport.extraAttributes ?? {}).some(
          (value) => typeof value !== "string",
        )
      )
        throw new TypeError("Invalid LiveKit transport configuration");
      return Object.freeze({
        ...transport,
        extraAttributes: Object.freeze({ ...transport.extraAttributes }),
      });
    }
    case "agora":
      if (
        typeof transport.channelName !== "string" ||
        !transport.channelName ||
        typeof transport.token !== "string" ||
        !transport.token ||
        !Number.isInteger(transport.uid) ||
        transport.uid <= 0 ||
        transport.uid > 0xffffffff
      )
        throw new TypeError(
          "Agora transport requires channelName, token and a nonzero uint32 uid",
        );
      return Object.freeze({ ...transport });
    case "trtc":
      return normalizeTRTC(transport);
    default:
      throw new TypeError("Unknown Spectrum transport type");
  }
}

interface SharedSessionConfig {
  avatarId: string;
  apiKey: string;
  appId: string;
  expireAt?: Date;
  sampleRate?: number;
  bitrate?: number;
  audioFormat?: AudioFormat | "pcm_s16le" | "ogg_opus";
  /** Opt in to bundled PCM → Ogg Opus encoding; requires audioFormat: "ogg_opus". */
  oggOpusEncoder?: OggOpusEncoderConfig;
  /** Collect a completed internally encoded stream. Enabling this retains audio until end=true. */
  onEncodedAudio?: (reqId: string, audio: Uint8Array) => void;
  useQueryAuth?: boolean;
  region?: string;
  consoleEndpointUrl?: string;
  ingressEndpointUrl?: string;
  extraParams?: Record<string, string>;
  onError?: (error: import("./errors.js").AvatarSDKError) => void;
  onClose?: () => void;
  /** Timeout per HTTP exchange / WebSocket upgrade / protocol handshake. */
  timeoutMs?: number;
}

interface PrismEgressOptions {
  livekitEgress?: LiveKitEgressConfig;
  agoraEgress?: AgoraEgressConfig;
  trtcEgress?: TRTCEgressConfig;
}

/** Exactly one Prism RTC provider, with no implicit output destination. */
export type PrismOutput = {
  [K in keyof PrismEgressOptions]-?: Required<Pick<PrismEgressOptions, K>> & {
    [Other in Exclude<keyof PrismEgressOptions, K>]?: never;
  };
}[keyof PrismEgressOptions];

export type PrismSessionConfig = SharedSessionConfig &
  PrismOutput & {
    model?: never;
    transport?: never;
  };

export interface SpectrumSessionConfig extends SharedSessionConfig {
  model?: never;
  transport: SpectrumTransport;
  livekitEgress?: never;
  agoraEgress?: never;
  trtcEgress?: never;
}

/** Internal input for normalization, also used by model-aware prewarming. */
export interface SessionConfig extends SharedSessionConfig, PrismEgressOptions {
  model?: Model;
  transport?: SpectrumTransport;
}

export function normalizeConfig(config: SessionConfig) {
  const model = config.model === undefined ? "prism" : config.model;
  if (model !== "prism" && model !== "spectrum")
    throw new TypeError("Unknown avatar model: " + model);
  if (model === "prism" && config.transport !== undefined)
    throw new TypeError("transport requires a SpectrumSession");
  const egress = [
    config.livekitEgress,
    config.agoraEgress,
    config.trtcEgress,
  ].filter((option) => option !== undefined);
  if (model === "spectrum" && egress.length)
    throw new TypeError("Egress options require a PrismSession");
  if (egress.length > 1)
    throw new TypeError("Configure only one egress provider");
  if (
    egress.some(
      (option) =>
        !option || typeof option !== "object" || Array.isArray(option),
    )
  )
    throw new TypeError("Invalid Prism egress configuration");
  const result = {
    ...config,
    model,
    trtcEgress: config.trtcEgress && normalizeTRTC(config.trtcEgress),
    transport: config.transport && normalizeTransport(config.transport),
    expireAt: new Date(config.expireAt?.getTime() ?? Date.now() + 3_600_000),
    sampleRate: config.sampleRate ?? 16_000,
    bitrate: config.bitrate ?? 0,
    audioFormat: config.audioFormat ?? AudioFormat.PCM_S16LE,
    region: config.region?.trim() || "auto",
    consoleEndpointUrl: config.consoleEndpointUrl ?? "",
    ingressEndpointUrl: config.ingressEndpointUrl ?? "",
    timeoutMs: config.timeoutMs ?? 10_000,
    extraParams: { ...config.extraParams },
    oggOpusEncoder:
      config.oggOpusEncoder && Object.freeze({ ...config.oggOpusEncoder }),
  };
  if (!Object.values(AudioFormat).includes(result.audioFormat as AudioFormat))
    throw new TypeError("Unsupported audio format");
  if (result.oggOpusEncoder) {
    if (result.audioFormat !== AudioFormat.OGG_OPUS)
      throw new TypeError("oggOpusEncoder requires audioFormat: ogg_opus");
    if (![8000, 12000, 16000, 24000, 48000].includes(result.sampleRate))
      throw new TypeError(
        "Opus sampleRate must be 8000, 12000, 16000, 24000 or 48000",
      );
    if (![10, 20, 40, 60].includes(result.oggOpusEncoder.frameDurationMs ?? 20))
      throw new TypeError("Opus frameDurationMs must be 10, 20, 40 or 60");
    if (
      !["voip", "audio", "restricted_lowdelay"].includes(
        result.oggOpusEncoder.application ?? "voip",
      )
    )
      throw new TypeError("Unsupported Opus application");
    if (
      !Number.isInteger(result.bitrate) ||
      (result.bitrate !== 0 &&
        (result.bitrate < 500 || result.bitrate > 512000))
    )
      throw new TypeError(
        "Opus bitrate must be 0 (automatic) or 500–512000 bits/s",
      );
  }
  if (!Number.isFinite(result.expireAt.getTime()))
    throw new TypeError("Invalid expireAt");
  if (!Number.isFinite(result.timeoutMs) || result.timeoutMs <= 0)
    throw new TypeError("timeoutMs must be positive");
  if (
    Object.values(result.extraParams).some((value) => typeof value !== "string")
  )
    throw new TypeError("extraParams values must be strings");
  if (result.region !== "auto") applyRegion(result, result.region);
  for (const key of [
    "model",
    "transport",
    "livekitEgress",
    "agoraEgress",
    "trtcEgress",
  ])
    Object.defineProperty(result, key, {
      writable: false,
      configurable: false,
    });
  return result;
}

export type ResolvedConfig = ReturnType<typeof normalizeConfig>;

export function applyRegion(
  config: {
    model?: Model;
    region: string;
    consoleEndpointUrl: string;
    ingressEndpointUrl: string;
  },
  region: string,
): void {
  config.region = region;
  const domain = region.startsWith("cn-") ? "spatialwalk.top" : "spatius.ai";
  config.consoleEndpointUrl ||= `https://console.${region}.${domain}/v1/console`;
  config.ingressEndpointUrl ||= `wss://api.${region}.${domain}/${config.model === "spectrum" ? "v3" : "v2"}/driveningress`;
}
