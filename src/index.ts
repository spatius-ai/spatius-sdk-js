export type { AvatarDetail } from "./network.js";
export {
  PrismSession,
  SpectrumSession,
  newPrismSession,
  newSpectrumSession,
  generateLogId,
} from "./session.js";
export {
  AudioFormat,
  type PrismSessionConfig,
  type SpectrumSessionConfig,
  type Model,
  type SpectrumTransport,
  type LiveKitEgressConfig,
  type AgoraEgressConfig,
  type TRTCEgressConfig,
  type OggOpusEncoderConfig,
} from "./config.js";
export {
  AvatarSDKError,
  AvatarSDKErrorCode,
  SessionTokenError,
  type ErrorContext,
} from "./errors.js";
export { prewarm, type PrewarmOptions, type PrewarmResult } from "./network.js";
export {
  configureTelemetry,
  shutdownTelemetry,
  DEFAULT_TELEMETRY_ENDPOINT,
} from "./telemetry.js";
