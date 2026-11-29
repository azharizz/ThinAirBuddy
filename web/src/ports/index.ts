// Ports: the only things features depend on. One adapter per platform + fakes (adapters/adapterFactory.ts).
import type { Mode } from '../domain/router';
import type { Schema } from '../domain/validate';

export type GroundingPlace = { title?: string; uri?: string; placeId?: string };
export type InferenceRequest = { task: string; prompt: string; text?: string; schema: Schema; mode: Mode; model: string; grounding?: 'maps' | 'search'; location?: { lat: number; lng: number };
  /** A photo (cloud only): base64 JPEG/PNG, e.g. an itinerary. */
  image?: { mime: string; data: string } };
export type InferenceResult = { raw: string; source: 'device' | 'cloud'; places?: GroundingPlace[] };

/** Firebase AI Logic only. onDeviceStatus: 'no_api' | 'available' | 'downloadable' | 'downloading' | 'unavailable'. */
export interface InferencePort {
  onDeviceStatus(): Promise<string>;
  generate(r: InferenceRequest): Promise<InferenceResult>;
}
/** Cloud sync (Firestore). */
export interface SyncPort {
  put(path: string, data: object): Promise<void>;
  get(path: string): Promise<Record<string, unknown> | null>;
  list(collection: string): Promise<Record<string, unknown>[]>;
}
/** Real internet check, never navigator.onLine. */
export interface ConnectivityPort { check(): Promise<boolean> }
export interface StoragePort { load<T>(key: string): T | undefined; save(key: string, value: unknown): void }

export type Env = 'prod' | 'test' | 'demo';
export type Adapters = {
  inference: InferencePort; sync: SyncPort; connectivity: ConnectivityPort; storage: StoragePort; env: Env;
  /** Starts the on-device model download; must run from a user gesture. */
  prepareDevice?: () => Promise<string>;
};
