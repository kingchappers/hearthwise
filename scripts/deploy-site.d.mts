export interface UploadEntry { key: string; cacheControl: string; contentType: string }
export interface SmokeResult { name: string; ok: boolean; detail: string }
export interface SmokeResponse { status: number; headers: Headers; text(): Promise<string> }
export type SmokeFetch = (path: string) => Promise<SmokeResponse>;
export const INVALIDATION_PATHS: readonly string[];
export function cacheControlFor(key: string): string;
export function contentTypeFor(key: string): string;
export function planUploads(files: readonly string[]): UploadEntry[];
export function runSmokeChecks(get: SmokeFetch, options: { assetPath: string }): Promise<SmokeResult[]>;
