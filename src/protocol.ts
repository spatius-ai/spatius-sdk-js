import protobuf from "protobufjs/light.js";
import schema from "./proto.json";

import spectrumSchema from "./spectrum.json";
import type { Model } from "./config.js";

const prism = protobuf.Root.fromJSON(schema).lookupType("message.Message");

const spectrum = protobuf.Root.fromJSON(spectrumSchema).lookupType(
  "spatius.spectrum.v3.Message",
);

export interface ServerErrorMessage {
  connectionId?: string;
  reqId?: string;
  code?: number;
  message?: string;
}

interface Envelope {
  type: number;
  serverConfirmSession?: { connectionId?: string };
  serverError?: ServerErrorMessage;
  serverResponseMotion?: {
    connectionId?: string;
    reqId?: string;
    end?: boolean;
  };
  serverResponseAnimation?: {
    connectionId?: string;
    reqId?: string;
    end?: boolean;
  };
}

export function encodeMessage(
  message: Record<string, unknown>,
  model: Model = "prism",
): Uint8Array {
  const messageType = model === "spectrum" ? spectrum : prism;
  const error = messageType.verify(message);
  if (error) throw new TypeError(error);
  return messageType.encode(messageType.create(message)).finish();
}

export function decodeMessage(
  data: Uint8Array,
  model: Model = "prism",
): Envelope {
  const messageType = model === "spectrum" ? spectrum : prism;
  return messageType.decode(data) as unknown as Envelope;
}
