import { PLAYER_ORDER } from '../constants/board';
import {
  OfflinePlayerRule,
  OfflineRemoteCommand,
  OfflineRemoteControlState,
  OfflineRemoteHostPacket,
  PlayerColor,
} from '../types/ludo';

export const OFFLINE_REMOTE_CHANNEL_NAME = 'ludo-mahal-offline-remote-v1';

export function createEmptyOfflineRemoteControl(): OfflineRemoteControlState {
  return {
    rulesByColor: {},
    consumedSeqByColor: {},
    forcedWinnerColor: null,
    lastCommandText: '',
    updatedAt: Date.now(),
  };
}

export function getBlockedOfflineColors(
  control: OfflineRemoteControlState
): PlayerColor[] {
  return PLAYER_ORDER.filter((c) => control.rulesByColor[c]?.blocked === true);
}

const VALID_OFFLINE_COMMAND_TYPES = new Set<OfflineRemoteCommand['type']>([
  'FORCE_DICE',
  'SET_PLAYER_RULE',
  'BLOCK_PLAYER',
  'DECLARE_WINNER',
  'RESET_RULES',
  'REQUEST_SYNC',
]);

export function isOfflineRemoteCommand(
  msg: unknown
): msg is OfflineRemoteCommand {
  if (!msg || typeof msg !== 'object') return false;
  const candidate = msg as { type?: unknown };
  return (
    typeof candidate.type === 'string' &&
    VALID_OFFLINE_COMMAND_TYPES.has(
      candidate.type as OfflineRemoteCommand['type']
    )
  );
}

export function applyOfflineRemoteCommand(
  prev: OfflineRemoteControlState,
  cmd: OfflineRemoteCommand
): OfflineRemoteControlState {
  const now = Date.now();
  switch (cmd.type) {
    case 'FORCE_DICE': {
      const value = Math.max(1, Math.min(6, Math.round(cmd.value)));
      const existingRule: OfflinePlayerRule = prev.rulesByColor[cmd.color] ?? {};
      const nextSeq = Math.max(
        (existingRule.nextDiceSeq ?? 0) + 1,
        cmd.seq || 1
      );
      return {
        ...prev,
        rulesByColor: {
          ...prev.rulesByColor,
          [cmd.color]: {
            ...existingRule,
            nextDice: value,
            nextDiceSeq: nextSeq,
          },
        },
        lastCommandText: `FORCE_DICE:${cmd.color}=${value}`,
        updatedAt: now,
      };
    }

    case 'SET_PLAYER_RULE': {
      const existingRule: OfflinePlayerRule = prev.rulesByColor[cmd.color] ?? {};
      const nextRule: OfflinePlayerRule = {
        ...existingRule,
        ...(cmd.patch.blockSixes !== undefined
          ? { blockSixes: cmd.patch.blockSixes }
          : {}),
        ...(cmd.patch.boostSixes !== undefined
          ? { boostSixes: cmd.patch.boostSixes }
          : {}),
        ...(cmd.patch.makeWinner !== undefined
          ? { makeWinner: cmd.patch.makeWinner }
          : {}),
      };
      if (nextRule.blockSixes && cmd.patch.blockSixes) {
        nextRule.boostSixes = false;
      } else if (nextRule.boostSixes && cmd.patch.boostSixes) {
        nextRule.blockSixes = false;
      }

      const nextRulesByColor: Partial<Record<PlayerColor, OfflinePlayerRule>> = {
        ...prev.rulesByColor,
        [cmd.color]: nextRule,
      };

      // Only one player can hold makeWinner priority at a time
      if (cmd.patch.makeWinner === true) {
        for (const c of PLAYER_ORDER) {
          if (c !== cmd.color && nextRulesByColor[c]?.makeWinner) {
            nextRulesByColor[c] = {
              ...nextRulesByColor[c],
              makeWinner: false,
            };
          }
        }
      }

      return {
        ...prev,
        rulesByColor: nextRulesByColor,
        lastCommandText: `RULE:${cmd.color}`,
        updatedAt: now,
      };
    }

    case 'BLOCK_PLAYER': {
      const existingRule: OfflinePlayerRule = prev.rulesByColor[cmd.color] ?? {};
      return {
        ...prev,
        rulesByColor: {
          ...prev.rulesByColor,
          [cmd.color]: {
            ...existingRule,
            blocked: cmd.blocked,
            ...(cmd.blocked ? { makeWinner: false } : {}),
          },
        },
        lastCommandText: `${cmd.blocked ? 'BLOCK' : 'UNBLOCK'}:${cmd.color}`,
        updatedAt: now,
      };
    }

    case 'DECLARE_WINNER': {
      const nextRules: Partial<Record<PlayerColor, OfflinePlayerRule>> = {
        ...prev.rulesByColor,
      };
      for (const c of PLAYER_ORDER) {
        nextRules[c] = {
          ...(nextRules[c] ?? {}),
          makeWinner: c === cmd.color,
          ...(c === cmd.color ? { blocked: false } : {}),
        };
      }
      return {
        ...prev,
        rulesByColor: nextRules,
        forcedWinnerColor: cmd.color,
        lastCommandText: `WINNER:${cmd.color}`,
        updatedAt: now,
      };
    }

    case 'RESET_RULES': {
      return {
        rulesByColor: {},
        consumedSeqByColor: prev.consumedSeqByColor,
        forcedWinnerColor: null,
        lastCommandText: 'RESET_RULES',
        updatedAt: now,
      };
    }

    case 'REQUEST_SYNC':
      return prev;

    default:
      return prev;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((b64u.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function encodeRtcSignal(
  desc: RTCSessionDescriptionInit
): Promise<string> {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp ?? '' });
  const raw = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      await writer.write(raw);
      await writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `LM1:${bytesToBase64Url(new Uint8Array(buf))}`;
    } catch {
      // Fallback to raw base64url
    }
  }
  return `LM0:${bytesToBase64Url(raw)}`;
}

export async function decodeRtcSignal(
  token: string
): Promise<RTCSessionDescriptionInit> {
  const trimmed = token.trim();
  if (trimmed.startsWith('LM1:')) {
    const payload = trimmed.slice(4);
    const bytes = base64UrlToBytes(payload);
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream unavailable');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(bytes as unknown as BufferSource);
    await writer.close();
    const text = await new Response(ds.readable).text();
    const parsed = JSON.parse(text) as { t: RTCSdpType; s: string };
    return { type: parsed.t, sdp: parsed.s };
  }
  if (trimmed.startsWith('LM0:')) {
    const payload = trimmed.slice(4);
    const text = new TextDecoder().decode(base64UrlToBytes(payload));
    const parsed = JSON.parse(text) as { t: RTCSdpType; s: string };
    return { type: parsed.t, sdp: parsed.s };
  }
  throw new Error('Invalid pairing code');
}

async function waitForIceGathering(
  pc: RTCPeerConnection,
  timeoutMs = 1500
): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      window.clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const timer = window.setTimeout(done, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

export interface HostRtcSession {
  offerCode: string;
  acceptAnswer: (answerCode: string) => Promise<void>;
  sendPacket: (packet: OfflineRemoteHostPacket) => boolean;
  close: () => void;
}

export async function createHostRtcSession(handlers: {
  onCommand: (cmd: OfflineRemoteCommand) => void;
  onStatusChange: (status: 'waiting' | 'connected' | 'closed') => void;
}): Promise<HostRtcSession> {
  if (typeof RTCPeerConnection === 'undefined') {
    throw new Error('WebRTC not supported in this browser');
  }
  const pc = new RTCPeerConnection({ iceServers: [] });
  const dc = pc.createDataChannel('ludo-remote', { ordered: true });

  const wireChannel = (channel: RTCDataChannel) => {
    channel.onopen = () => handlers.onStatusChange('connected');
    channel.onclose = () => handlers.onStatusChange('closed');
    channel.onerror = () => handlers.onStatusChange('closed');
    channel.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as OfflineRemoteCommand;
        if (parsed && typeof parsed.type === 'string') {
          handlers.onCommand(parsed);
        }
      } catch {
        // ignore malformed packets
      }
    };
  };

  wireChannel(dc);
  pc.onconnectionstatechange = () => {
    if (
      pc.connectionState === 'disconnected' ||
      pc.connectionState === 'failed' ||
      pc.connectionState === 'closed'
    ) {
      handlers.onStatusChange('closed');
    }
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceGathering(pc);

  const localDesc = pc.localDescription;
  if (!localDesc) {
    pc.close();
    throw new Error('Failed to create local offer');
  }
  const offerCode = await encodeRtcSignal(localDesc);

  return {
    offerCode,
    acceptAnswer: async (answerCode: string) => {
      const remoteDesc = await decodeRtcSignal(answerCode);
      if (remoteDesc.type !== 'answer') {
        throw new Error('Expected response code from Remote Controller');
      }
      await pc.setRemoteDescription(remoteDesc);
    },
    sendPacket: (packet: OfflineRemoteHostPacket) => {
      if (dc.readyState === 'open') {
        dc.send(JSON.stringify(packet));
        return true;
      }
      return false;
    },
    close: () => {
      try {
        dc.close();
      } catch {
        // ignore
      }
      try {
        pc.close();
      } catch {
        // ignore
      }
      handlers.onStatusChange('closed');
    },
  };
}

export interface RemoteRtcSession {
  answerCode: string;
  sendCommand: (cmd: OfflineRemoteCommand) => boolean;
  close: () => void;
}

export async function joinHostRtcSession(
  offerCode: string,
  handlers: {
    onPacket: (packet: OfflineRemoteHostPacket) => void;
    onStatusChange: (status: 'connecting' | 'connected' | 'closed') => void;
  }
): Promise<RemoteRtcSession> {
  if (typeof RTCPeerConnection === 'undefined') {
    throw new Error('WebRTC not supported in this browser');
  }
  const remoteDesc = await decodeRtcSignal(offerCode);
  if (remoteDesc.type !== 'offer') {
    throw new Error('Expected host pairing code from Main Game');
  }

  const pc = new RTCPeerConnection({ iceServers: [] });
  let activeChannel: RTCDataChannel | null = null;

  pc.ondatachannel = (ev) => {
    const ch = ev.channel;
    activeChannel = ch;
    ch.onopen = () => handlers.onStatusChange('connected');
    ch.onclose = () => handlers.onStatusChange('closed');
    ch.onerror = () => handlers.onStatusChange('closed');
    ch.onmessage = (msgEv) => {
      try {
        const parsed = JSON.parse(String(msgEv.data)) as OfflineRemoteHostPacket;
        if (parsed && typeof parsed.type === 'string') {
          handlers.onPacket(parsed);
        }
      } catch {
        // ignore malformed packets
      }
    };
  };

  pc.onconnectionstatechange = () => {
    if (
      pc.connectionState === 'disconnected' ||
      pc.connectionState === 'failed' ||
      pc.connectionState === 'closed'
    ) {
      handlers.onStatusChange('closed');
    }
  };

  await pc.setRemoteDescription(remoteDesc);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIceGathering(pc);

  const localDesc = pc.localDescription;
  if (!localDesc) {
    pc.close();
    throw new Error('Failed to create answer');
  }
  const answerCode = await encodeRtcSignal(localDesc);

  return {
    answerCode,
    sendCommand: (cmd: OfflineRemoteCommand) => {
      if (activeChannel && activeChannel.readyState === 'open') {
        activeChannel.send(JSON.stringify(cmd));
        return true;
      }
      return false;
    },
    close: () => {
      try {
        activeChannel?.close();
      } catch {
        // ignore
      }
      try {
        pc.close();
      } catch {
        // ignore
      }
      handlers.onStatusChange('closed');
    },
  };
}
