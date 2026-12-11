import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { integrity, verifyArtifact } from "../scripts/release.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const [flag, destination] = process.argv.slice(2);
if (
  process.argv.length > 2 &&
  (flag !== "--artifact-dir" || !destination || process.argv.length !== 4)
)
  throw new Error("Usage: package.mjs [--artifact-dir <directory>]");
const temp = mkdtempSync(join(tmpdir(), "spatius-package-"));
const npm = (args, cwd) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: "utf8",
  });

try {
  const [pack] = JSON.parse(
    npm(
      ["pack", "--ignore-scripts", "--json", "--pack-destination", temp],
      root,
    ),
  );
  assert.equal(pack.name, "@spatius/server-sdk");
  assert.equal(
    pack.version,
    JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version,
  );
  for (const path of [
    "dist/index.js",
    "dist/index.cjs",
    "dist/index.d.ts",
    "dist/index.d.cts",
    "dist/opus.wasm",
    "dist/LICENSE.opus",
    "dist/LICENSE.emscripten",
    "dist/LICENSE.musl",
    "LICENSE",
    "README.md",
    "proto/message.proto",
    "proto/spectrum/spectrum.proto",
  ])
    assert.ok(
      pack.files.some((file) => file.path === path),
      `Missing ${path}`,
    );
  assert.ok(
    pack.files.every((file) =>
      /^(dist\/|proto\/(message|spectrum\/spectrum)\.proto$|package.json$|README.md$|LICENSE$)/.test(
        file.path,
      ),
    ),
    "Unexpected package contents",
  );
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({ name: "consumer", private: true }),
  );
  npm(
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      join(temp, pack.filename),
    ],
    temp,
  );
  const sample = `
    sdk.configureTelemetry('');
    if ('newAvatarSession' in sdk || 'AvatarSession' in sdk) throw new Error('Unexpected beta API');
    const config = { apiKey: 'key', appId: 'app', avatarId: 'avatar', region: 'us-west' };
    const prismConfig = { ...config, agoraEgress: { channelName: 'room' } };
    const session = sdk.newPrismSession(prismConfig);
    if (session.config.sampleRate !== 16000 || !(session instanceof sdk.PrismSession)) throw new Error('Invalid Prism export');
    if (!(sdk.newSpectrumSession({ ...config, transport: { type: 'agora', channelName: 'room', token: 'pub', uid: 42 } }) instanceof sdk.SpectrumSession)) throw new Error('Invalid Spectrum export');
    if (!session.config.ingressEndpointUrl.includes('api.us-west.spatius.ai')) throw new Error('Invalid endpoint');
    (async () => {
      let completed;
      const encoded = new sdk.PrismSession({ ...prismConfig, audioFormat: 'ogg_opus', oggOpusEncoder: {}, onEncodedAudio: (_, bytes) => { completed = Buffer.from(bytes); } });
      // Exercise the installed ESM/CJS asset loader and session integration without network access.
      encoded.state = 'open';
      encoded.socket = { readyState: 1, send: (_, callback) => callback() };
      await encoded.sendAudio(Buffer.alloc(640), true);
      if (!completed || completed.toString('ascii', 0, 4) !== 'OggS' || !completed.includes(Buffer.from('OpusHead'))) throw new Error('Packaged encoder failed');
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  for (const [filename, prefix] of [
    ["consumer.mjs", "import * as sdk from '@spatius/server-sdk';"],
    ["consumer.cjs", "const sdk = require('@spatius/server-sdk');"],
  ]) {
    writeFileSync(join(temp, filename), prefix + sample);
    execFileSync(process.execPath, [filename], { cwd: temp, stdio: "inherit" });
  }
  for (const filename of ["consumer.mts", "consumer.cts"]) {
    writeFileSync(
      join(temp, filename),
      `import * as sdk from '@spatius/server-sdk';
      const credentials = { apiKey: 'key', appId: 'app', avatarId: 'avatar' };
      const pc: sdk.PrismSessionConfig = { ...credentials, agoraEgress: { channelName: 'room' } };
      const sc: sdk.SpectrumSessionConfig = { ...credentials, transport: { type: 'agora', channelName: 'room', token: 'pub', uid: 42 } };
      const prism: sdk.PrismSession = sdk.newPrismSession(pc);
      const spectrum: sdk.SpectrumSession = sdk.newSpectrumSession(sc);
      new sdk.PrismSession(pc);
      new sdk.SpectrumSession(sc);
      for (const session of [prism, spectrum]) {
        const send: Promise<string> = session.sendAudio(new Uint8Array(), true);
        const interrupt: Promise<string> = session.interrupt();
      }
      spectrum.userSpeakStart();
      spectrum.userSpeakEnd();
      spectrum.beginReply({ expressions: [spectrum.getAvatarDetail().defaultEmotion] });
      const rtc: sdk.SpectrumTransport = spectrum.config.transport;
      // @ts-expect-error Prism requires an RTC output provider
      new sdk.PrismSession(credentials);
      // @ts-expect-error Prism cannot configure two output providers
      sdk.newPrismSession({ ...pc, trtcEgress: { sdkAppId: 42, userId: 'u', userSig: 'sig', roomId: 1 } });
      // @ts-expect-error Prism does not expose downstream frames
      prism.config.transportFrames;
      // @ts-expect-error Spectrum has no implicit output transport
      sdk.newSpectrumSession(credentials);
      // @ts-expect-error WebSocket is not a Spectrum destination
      new sdk.SpectrumSession({ ...credentials, transport: { type: 'websocket' } });
      // @ts-expect-error Spectrum does not expose downstream frames
      spectrum.config.transportFrames;
      // @ts-expect-error Spectrum config cannot be used for Prism
      sdk.newPrismSession(sc);
      // @ts-expect-error Prism config cannot be used for Spectrum
      new sdk.SpectrumSession(pc);
      // @ts-expect-error Prism does not have expression metadata
      prism.getAvatarDetail();
      // @ts-expect-error Prism does not have ASR turns
      prism.userSpeakStart();
      // @ts-expect-error Prism does not have ASR turns
      prism.userSpeakEnd();
      // @ts-expect-error Prism does not have explicit replies
      prism.beginReply({ expressions: ['calm'] });
      // @ts-expect-error beginReply takes an options object
      spectrum.beginReply('calm');
      // @ts-expect-error Removed beta method
      spectrum.setExpression('calm');
      // @ts-expect-error Removed beta type
      type Legacy = sdk.SessionConfig;
      // @ts-expect-error Removed beta constructor
      new sdk.AvatarSession(credentials);
      // @ts-expect-error Removed beta factory
      sdk.newAvatarSession(credentials);
    `,
    );
  }
  execFileSync(
    process.execPath,
    [
      resolve(root, "node_modules/typescript/bin/tsc"),
      "--noEmit",
      "--strict",
      "--module",
      "NodeNext",
      "--target",
      "ES2022",
      "consumer.mts",
      "consumer.cts",
    ],
    { cwd: temp, stdio: "inherit" },
  );
  const installed = JSON.parse(
    readFileSync(
      join(temp, "node_modules/@spatius/server-sdk/package.json"),
      "utf8",
    ),
  );
  assert.equal(installed.publishConfig.access, "public");
  assert.equal(installed.version, pack.version);
  if (destination) {
    const directory = resolve(destination);
    const bytes = readFileSync(join(temp, pack.filename));
    assert.equal(integrity(bytes), pack.integrity);
    mkdirSync(directory, { recursive: true });
    copyFileSync(join(temp, pack.filename), join(directory, pack.filename));
    writeFileSync(
      join(directory, "release-artifact.json"),
      JSON.stringify(
        {
          name: pack.name,
          version: pack.version,
          filename: pack.filename,
          integrity: pack.integrity,
        },
        null,
        2,
      ) + "\n",
    );
    await verifyArtifact(directory, pack.version);
  }
  console.log(
    `Verified ${pack.filename}: ESM, CommonJS, both declaration formats, and package contents.`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
