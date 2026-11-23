/**
 * Code shared by web, realtime and worker.
 * Realtime events are namespaced ("system.*", later "message.*", "task.*", "lead.*")
 * so new modules (including calls later) can be added without breaking old clients.
 */

export const PROTOCOL_VERSION = 1;

export const RealtimeEvent = {
  Hello: "system.hello",
  Ping: "system.ping",
  Pong: "system.pong",
} as const;

export type RealtimeEventName = (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

export interface HelloPayload {
  protocol: number;
  server: string;
  time: string; // ISO-8601, UTC
}

export const QueueName = {
  System: "system",
} as const;

export type ServiceName = "web" | "realtime" | "worker";

export interface HealthResponse {
  ok: true;
  service: ServiceName;
  version: string;
  time: string;
}

export function health(service: ServiceName, version = "0.0.0"): HealthResponse {
  return { ok: true, service, version, time: new Date().toISOString() };
}
