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

Choose the constructor that matches your avatar. Prism (V2) streams audio to an animation session; Spectrum (V3) also supports speech turns and expression-aware replies. Both models can run in the same process. `new PrismSession(config)` and `new SpectrumSession(config)` are equivalent to the factories below.

### Prism: stream audio

```ts
import { newPrismSession } from "@spatius/server-sdk";

await using session = newPrismSession({ apiKey, appId, avatarId });
await session.init();
await session.start();
await session.sendAudio(pcm, true); // true marks the last chunk of this request
// Keep the session open until playback is complete.
```

### Spectrum: choose an expression for a reply

```ts
import { newSpectrumSession } from "@spatius/server-sdk";

await using session = newSpectrumSession({
  apiKey,
  appId,
  avatarId,
  transport: { type: "livekit", url: roomUrl, token: publisherToken },
});
await session.init();
const { availableEmotions } = session.getAvatarDetail();
await session.start();
if (availableEmotions.includes("happy")) {
  await session.beginReply({ expressions: ["happy"] });
}
await session.sendAudio(pcm, true); // otherwise starts the reply with the avatar's default
// Keep the session open until playback is complete.
```

Spectrum defaults to WebSocket motion output. For Agora, pass `transport: { type: "agora", channelName, token, uid }` with the nonzero publisher UID authorized by the token. Prism continues to accept `livekitEgress` and `agoraEgress`.

For TRTC, pass `trtcEgress: { sdkAppId, userId, userSig, roomId }` on Prism or `transport: { type: "trtc", sdkAppId, userId, userSig, roomId }` on Spectrum. Use a nonzero numeric `roomId` **or** a nonempty `strRoomId`, not both. Both models forward the optional `role` (20 anchor, 21 audience), `scene` (0 VideoCall, 1 Live, 2 AudioCall, 3 VoiceChatRoom), `streamId`, `userDefineRecordId`, `privateMapKey`, and `businessInfo`. Omitting `scene` leaves it unset; passing `0` explicitly requests VideoCall. The SDK does not drop options to fit a native backend: an unsupported combination must be rejected during session setup. Keep `userSig` and `privateMapKey` out of logs.

Spectrum `init()` fetches the avatar’s expression metadata. `beginReply` starts one reply: pass one or more unique labels from `availableEmotions`, in the desired order. Each is sent at strength 1.0. You cannot change expressions mid-reply. Omit `beginReply` to have `sendAudio` open a reply using `defaultEmotion`.

For ASR-driven turns, call `await session.userSpeakStart()` on speech onset and `await session.userSpeakEnd()` before `beginReply` or `sendAudio`. Starting speech during a reply interrupts it. Both models expose `interrupt()` for explicit cancellation: Prism requires RTC egress, while Spectrum supports any transport.

### Migrating from the beta API

- Replace `newAvatarSession(config)` or `new AvatarSession(config)` with the Prism factory or class if `model` was omitted or `"prism"`; use the Spectrum factory or class if it was `"spectrum"`. Remove `model` from session configs. In TypeScript, replace `SessionConfig` with `PrismSessionConfig` or `SpectrumSessionConfig`.
- On Spectrum, replace `setExpression("happy", "calm")` with `beginReply({ expressions: ["happy", "calm"] })`. Audio-only callers need no extra step. Prism does not expose expression, metadata, or speech-turn methods.
- `prewarm` still accepts `model`: use `prewarm({ appId, model: "spectrum" })` for the V3 ingress endpoint. Omitting `model` selects Prism V2.

## Documentation

See the Spatius documentation at [docs.spatius.ai](https://docs.spatius.ai).

## License

MIT. The bundled libopus codec uses its own BSD-style license.
