import dns from 'node:dns';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import { ProbeResult, TargetConfig } from '../types.js';

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function probeHttp(target: TargetConfig): Promise<ProbeResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), target.timeoutMs);

  try {
    const response = await fetch(target.endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'user-agent': 'NetProbe-SLA/0.1.0',
      },
    });
    const latencyMs = roundMs(performance.now() - started);
    const ok = response.status === target.expectedStatus;

    // Drain body cleanly to avoid leaking sockets
    try {
      await response.arrayBuffer();
    } catch {
      // Ignore body read error if status already received
    }

    return {
      targetId: target.id,
      type: 'http',
      endpoint: target.endpoint,
      ok,
      latencyMs,
      statusCode: response.status,
      error: ok ? undefined : `Expected HTTP ${target.expectedStatus}, got ${response.status}`,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    const latencyMs = roundMs(performance.now() - started);
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? `HTTP timeout after ${target.timeoutMs}ms`
          : err.message
        : String(err);

    return {
      targetId: target.id,
      type: 'http',
      endpoint: target.endpoint,
      ok: false,
      latencyMs,
      error: message,
      timestamp: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseTcpEndpoint(endpoint: string): { host: string; port: number } {
  const trimmed = endpoint.trim();
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon === -1) {
    throw new Error(`Invalid TCP endpoint "${endpoint}". Expected "host:port".`);
  }
  const host = trimmed.slice(0, lastColon).replace(/^\[|\]$/g, '');
  const port = Number(trimmed.slice(lastColon + 1));
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid TCP endpoint "${endpoint}". Expected valid "host:port".`);
  }
  return { host, port };
}

export async function probeTcp(target: TargetConfig): Promise<ProbeResult> {
  const started = performance.now();
  let host: string;
  let port: number;
  try {
    ({ host, port } = parseTcpEndpoint(target.endpoint));
  } catch (err) {
    return {
      targetId: target.id,
      type: 'tcp',
      endpoint: target.endpoint,
      ok: false,
      latencyMs: roundMs(performance.now() - started),
      error: err instanceof Error ? err.message : String(err),
      timestamp: new Date().toISOString(),
    };
  }

  return new Promise<ProbeResult>((resolve) => {
    let settled = false;
    const socket = net.createConnection({ host, port });

    const finish = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.destroy();
      resolve({
        targetId: target.id,
        type: 'tcp',
        endpoint: target.endpoint,
        ok,
        latencyMs: roundMs(performance.now() - started),
        error,
        timestamp: new Date().toISOString(),
      });
    };

    const timer = setTimeout(() => {
      finish(false, `TCP timeout after ${target.timeoutMs}ms`);
    }, target.timeoutMs);

    socket.once('connect', () => finish(true));
    socket.once('error', (err) => finish(false, err.message));
  });
}

export async function probeDns(target: TargetConfig): Promise<ProbeResult> {
  const started = performance.now();
  const hostname = target.endpoint.trim();

  const resolvePromise =
    hostname === 'localhost'
      ? dns.promises.lookup(hostname)
      : dns.promises.resolve(hostname, target.dnsRecordType);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`DNS timeout after ${target.timeoutMs}ms`));
    }, target.timeoutMs);
  });

  try {
    await Promise.race([resolvePromise, timeoutPromise]);
    return {
      targetId: target.id,
      type: 'dns',
      endpoint: target.endpoint,
      ok: true,
      latencyMs: roundMs(performance.now() - started),
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    return {
      targetId: target.id,
      type: 'dns',
      endpoint: target.endpoint,
      ok: false,
      latencyMs: roundMs(performance.now() - started),
      error: err instanceof Error ? err.message : String(err),
      timestamp: new Date().toISOString(),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function executeProbe(target: TargetConfig): Promise<ProbeResult> {
  switch (target.type) {
    case 'http':
      return probeHttp(target);
    case 'tcp':
      return probeTcp(target);
    case 'dns':
      return probeDns(target);
  }
}
