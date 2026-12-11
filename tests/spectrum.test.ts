import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import protobuf from "protobufjs";
import {
  configureTelemetry,
  PrismSession,
  SpectrumSession,
  newPrismSession,
  newSpectrumSession,
  prewarm,
  type SpectrumTransport,
} from "../src/index.js";
import { server, waitFor } from "./server.js";

configureTelemetry("");
const spectrum = (
  await protobuf.load(
    fileURLToPath(new URL("../proto/spectrum/spectrum.proto", import.meta.url)),
  )
).lookupType("spatius.spectrum.v3.Message");
const metadata = {
  availableEmotions: ["calm", "happy"],
  defaultEmotion: "calm",
};

test("Prism and Spectrum sessions coexist and preserve their wire contracts", async (t) => {
  const legacy = await server(t);
  const next = await server(t, {
    protocol: spectrum,
    http(req, res) {
      if (req.method === "GET") {
        assert.equal(req.url, "/proxy/v3/avatar/avatar%2F123?keep=1");
        assert.equal(req.headers["x-app-id"], "app & id");
        assert.equal(req.headers["x-session-key"], "session & token");
        res.end(JSON.stringify(metadata));
      } else res.end(JSON.stringify({ sessionToken: "session & token" }));
    },
  });
  const frames: Uint8Array[] = [];
  const prism = new PrismSession(legacy.config);
  const session = new SpectrumSession({
    ...next.config,
    ingressEndpointUrl: next.url + "/proxy/v3/driveningress?keep=1",
    transportFrames: (data, end) => {
      if (end) frames.push(data);
    },
  });
  t.after(() => Promise.all([prism.close(), session.close()]));
  await Promise.all([prism.init(), session.init()]);
  assert.deepEqual(session.getAvatarDetail(), metadata);
  assert.equal(legacy.requests.length, 1);
  assert.equal(next.requests.length, 2);
  await Promise.all([prism.start(), session.start()]);
  assert.match(
    next.upgrades[0]!.url!,
    /^\/proxy\/v3\/driveningress\/websocket\?/,
  );
  assert.equal(next.messages[0]!.clientConfigureSession.audioSampleRate, 16000);
  assert.equal(legacy.messages[0]!.clientConfigureSession.sampleRate, 16000);
  for (const method of [
    "getAvatarDetail",
    "userSpeakStart",
    "userSpeakEnd",
    "beginReply",
    "setExpression",
  ])
    assert.equal(method in prism, false, method);
  assert.equal("setExpression" in session, false);
  const warnings = t.mock.method(console, "warn", () => {});
  const first = await session.userSpeakStart();
  const second = await session.userSpeakStart();
  assert.notEqual(second, first);
  assert.match(warnings.mock.calls[0]!.arguments.join(" "), new RegExp(first));
  await assert.rejects(
    session.beginReply({ expressions: ["happy"] }),
    /beginReply.*listening.*userSpeakEnd/,
  );
  await assert.rejects(
    session.sendAudio(Buffer.alloc(2)),
    /sendAudio.*listening.*userSpeakEnd/,
  );
  assert.equal(await session.userSpeakEnd(), second);
  await assert.rejects(
    session.userSpeakEnd(),
    new RegExp("userSpeakEnd.*awaiting_expression.*" + second),
  );
  await assert.rejects(
    session.beginReply({ expressions: ["invalid"] }),
    /Unsupported emotion/,
  );
  await assert.rejects(
    session.beginReply({ expressions: ["happy", "happy"] }),
    /unique/,
  );
  await assert.rejects(session.beginReply({ expressions: [] }), /one or more/);
  assert.equal(
    await session.beginReply({ expressions: ["happy", "calm"] }),
    second,
  );
  await assert.rejects(
    session.beginReply({ expressions: ["happy"] }),
    /replying/,
  );
  assert.equal(await session.sendAudio(Buffer.from([1, 2])), second);
  const third = await session.userSpeakStart();
  assert.equal(warnings.mock.callCount(), 1);
  assert.deepEqual(
    await Promise.all([
      session.userSpeakEnd(),
      session.sendAudio(Buffer.from([3, 4]), true),
    ]),
    [third, third],
  );
  const reply = await session.sendAudio(Buffer.from([5, 6]), true);
  assert.notEqual(reply, third);
  assert.equal(await session.interrupt(), reply);
  await waitFor(() => next.messages.length >= 13);
  assert.deepEqual(
    next.messages.map((m) => m.type),
    [1, 7, 7, 9, 10, 3, 7, 9, 10, 3, 10, 3, 6],
  );
  const expressions = next.messages
    .filter((m) => m.type === 10)
    .map((m) => m.clientSetExpression);
  assert.deepEqual(
    expressions.map((x) => [x.reqId, x.expressions]),
    [
      [
        second,
        [
          { label: "happy", strength: 1 },
          { label: "calm", strength: 1 },
        ],
      ],
      [third, [{ label: "calm", strength: 1 }]],
      [reply, [{ label: "calm", strength: 1 }]],
    ],
  );
  assert.deepEqual(next.messages[9]!.clientAudioInput, {
    reqId: third,
    end: true,
    audio: Buffer.from([3, 4]),
  });
  const motion = spectrum
    .encode({
      type: 5,
      serverResponseMotion: {
        reqId: reply,
        end: true,
        animation: { keyframes: [{ expr: [0.5] }] },
      },
    })
    .finish();
  next.sockets[0]!.send(motion);
  await waitFor(() => frames.length === 1);
  assert.deepEqual(Buffer.from(frames[0]!), Buffer.from(motion));
  assert.equal(next.requests.length, 2);
});

test("Spectrum RTC encodes the selected destination", async (t) => {
  for (const transport of [
    { type: "websocket" },
    {
      type: "livekit",
      url: "wss://rtc.example",
      token: "pub",
      extraAttributes: { agent: "test" },
    },
    { type: "agora", channelName: "room", token: "pub", uid: 42 },
    {
      type: "trtc",
      sdkAppId: 123,
      userId: "publisher",
      userSig: " test/+== ",
      strRoomId: "main-room",
      role: 21,
      streamId: "stream",
      userDefineRecordId: "record",
      privateMapKey: "test-map-key",
      businessInfo: "{}",
      scene: 0,
    },
    {
      type: "trtc",
      sdkAppId: 123,
      userId: "publisher",
      userSig: "test",
      roomId: 42,
    },
  ] satisfies SpectrumTransport[]) {
    const rtc = await server(t, {
      protocol: spectrum,
      http(req, res) {
        res.end(
          JSON.stringify(
            req.method === "GET" ? metadata : { sessionToken: "token" },
          ),
        );
      },
    });
    const session = newSpectrumSession({
      ...rtc.config,
      ingressEndpointUrl: rtc.url + "/v3/driveningress",
      transport,
    });
    t.after(() => session.close());
    await session.init();
    await session.start();
    const { type, ...fields } = transport;
    assert.deepEqual(rtc.messages[0]!.clientConfigureSession.transport, {
      [type]: fields,
    });
  }
});

test("model validation, prewarming and retry after a failed detail lookup", async (t) => {
  let gets = 0;
  const api = await server(t, {
    http(req, res) {
      if (req.method === "GET") {
        gets++;
        res.end(
          JSON.stringify(
            gets === 1 ? { ...metadata, defaultEmotion: "unknown" } : metadata,
          ),
        );
      } else res.end(JSON.stringify({ sessionToken: "token" }));
    },
  });
  const config = {
    ...api.config,
    ingressEndpointUrl: api.url + "/v3/driveningress",
  };
  assert.throws(
    // @ts-expect-error The session constructor selects its model.
    () => new PrismSession({ ...config, model: "spectrum" }),
    /config.model/,
  );
  assert.throws(
    // @ts-expect-error Prism does not accept Spectrum transport options.
    () => newPrismSession({ ...config, transport: { type: "websocket" } }),
    /SpectrumSession/,
  );
  assert.throws(
    () =>
      newSpectrumSession({
        ...config,
        // @ts-expect-error Spectrum does not accept Prism egress options.
        agoraEgress: { channelName: "room" },
      }),
    /PrismSession/,
  );
  assert.throws(
    () =>
      newSpectrumSession({
        ...config,
        transport: { type: "agora", channelName: "room", token: "t", uid: 0 },
      }),
    /nonzero/,
  );
  const s = newSpectrumSession(config);
  assert.throws(
    () =>
      newSpectrumSession({
        ...config,
        transport: {
          type: "trtc",
          sdkAppId: 123,
          userId: "publisher",
          userSig: " ",
          roomId: 42,
        },
      }),
    /userSig/,
  );
  t.after(() => s.close());
  await assert.rejects(s.init(), /expression metadata/);
  await s.init();
  assert.equal(gets, 2);
  assert.equal(s.getAvatarDetail().defaultEmotion, "calm");
  for (const [model, v] of [
    ["prism", "v2"],
    ["spectrum", "v3"],
  ] as const) {
    assert.match(
      (await prewarm({ model, appId: "app", region: "us-west" }))
        .ingressEndpointUrl,
      new RegExp("/" + v + "/driveningress$"),
    );
  }
});

test("a rejected Spectrum handshake surfaces the server error on the V3 endpoint", async (t) => {
  const api = await server(t, {
    protocol: spectrum,
    http(req, res) {
      res.end(
        JSON.stringify(
          req.method === "GET" ? metadata : { sessionToken: "token" },
        ),
      );
    },
    handshake(ws) {
      ws.send(
        spectrum
          .encode({
            type: 4,
            serverError: {
              code: 3,
              message: "invalid Agora transport",
              connectionId: "bad-session",
            },
          })
          .finish(),
      );
    },
  });
  const s = newSpectrumSession({
    ...api.config,
    ingressEndpointUrl: api.url + "/v3/driveningress",
  });
  t.after(() => s.close());
  await s.init();
  await assert.rejects(s.start(), {
    code: "invalidEgressConfig",
    phase: "websocket_handshake",
    connectionId: "bad-session",
  });
  assert.equal(api.upgrades.length, 1);
  assert.match(api.upgrades[0]!.url!, /^\/v3\/driveningress\/websocket\?/);
});
