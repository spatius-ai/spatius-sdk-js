# Spatius Server SDK

JavaScript and TypeScript server SDK for creating Spatius avatar sessions.

## Installation

```bash
npm install @spatius/server-sdk
```

Requires Node.js 22 or later. Supports ESM and CommonJS, with TypeScript declarations included.

For built-in PCM → Opus encoding, set `audioFormat: "ogg_opus"` and
`oggOpusEncoder: {}`. No native dependencies are needed; see the [example](examples/opus.ts).

## Session model

Existing calls to `newAvatarSession(config)` use Prism V2. Choose `model: "spectrum"` for a Spectrum V3 avatar. Both models can run in the same Node.js process.

```ts
import { newAvatarSession } from "@spatius/server-sdk";

const session = newAvatarSession({
  model: "spectrum",
  apiKey,
  appId,
  avatarId,
  transport: { type: "livekit", url: roomUrl, token: publisherToken },
});
try {
  await session.init();
  await session.start();
  await session.sendAudio(pcm, true);
} finally {
  await session.close();
}
```

Spectrum defaults to WebSocket motion output. For Agora, pass `transport: { type: "agora", channelName, token, uid }` with the nonzero publisher UID authorized by the token. Prism continues to accept `livekitEgress` and `agoraEgress`.

Spectrum `init()` fetches the avatar’s expression metadata once. Read it with `session.getAvatarDetail()`. Each reply starts with its default expression unless you call `await session.setExpression("happy")` before sending audio. Labels must be supported by the avatar and are sent at strength 1.0.

For ASR-driven turns, call `await session.userSpeakStart()` on speech onset and `await session.userSpeakEnd()` before sending reply audio. Starting speech during a reply interrupts it. For explicit cancellation, use `await session.interrupt()` on any Spectrum transport. Pass the same model to `prewarm({ appId, model: "spectrum" })` to resolve its ingress endpoint.

## Documentation

See the Spatius documentation at [docs.spatius.ai](https://docs.spatius.ai).

## License

MIT. The bundled libopus codec uses its own BSD-style license.
