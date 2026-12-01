import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { ApsClient } from './aps-client.js';
const signedUpload = z.object({ uploadKey: z.string(), urls: z.array(z.url()).min(1) });
const signedDownload = z.object({
  status: z.string(),
  url: z.url().optional(),
  size: z.number().optional(),
});
function safeKey(value: string): string {
  if (!/^[a-z0-9_-]{3,128}$/.test(value))
    throw new AppError(
      422,
      'INVALID_BUCKET',
      'APS bucket key must use lowercase letters, digits, underscores or hyphens.',
    );
  return value;
}
function objectKey(value: string): string {
  if (!/^[a-zA-Z0-9_.-]{1,160}$/.test(value))
    throw new AppError(422, 'INVALID_OBJECT_KEY', 'Invalid OSS object key.');
  return value;
}
export function trustedSignedUrl(value: string): string {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  const allowed = ['amazonaws.com', 'cloudfront.net', 'autodesk.com'].some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  if (url.protocol !== 'https:' || !allowed || url.username || url.password)
    throw new AppError(502, 'APS_BAD_RESPONSE', 'APS returned an untrusted signed storage URL.');
  return url.toString();
}
export class OssStorage {
  constructor(
    private readonly env: AppEnv,
    private readonly client: ApsClient,
    private readonly bucketOverride?: string,
  ) {}
  get bucket() {
    return safeKey(this.bucketOverride ?? this.env.APS_BUCKET_KEY);
  }
  key(extension: string) {
    return `${randomUUID()}.${objectKey(extension)}`;
  }
  urn(key: string) {
    return `urn:adsk.objects:os.object:${encodeURIComponent(this.bucket)}/${encodeURIComponent(objectKey(key))}`;
  }
  private path(key: string) {
    return `/buckets/${encodeURIComponent(this.bucket)}/objects/${encodeURIComponent(objectKey(key))}`;
  }
  async ensureBucket(): Promise<void> {
    const path = `/buckets/${encodeURIComponent(this.bucket)}/details`;
    const existing = await this.client.request('GET', this.client.oss(path), undefined, true);
    if (existing) return;
    await this.client.request('POST', this.client.oss('/buckets'), {
      bucketKey: this.bucket,
      policyKey: 'temporary',
    });
  }
  async upload(key: string, data: Buffer): Promise<void> {
    const path = this.path(key);
    const signed = signedUpload.parse(
      await this.client.request('GET', this.client.oss(`${path}/signeds3upload`)),
    );
    if (signed.urls.length !== 1)
      throw new AppError(502, 'APS_BAD_RESPONSE', 'Expected a single S3 upload URL.');
    const url = signed.urls[0]!;
    const trustedUrl = trustedSignedUrl(url);
    let response: Response;
    try {
      response = await fetch(trustedUrl, {
        method: 'PUT',
        redirect: 'error',
        body: new Uint8Array(data),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new AppError(502, 'APS_UPLOAD_FAILED', 'S3 upload failed.');
    }
    if (!response.ok)
      throw new AppError(502, 'APS_UPLOAD_FAILED', `S3 upload returned HTTP ${response.status}.`);
    await this.client.request('POST', this.client.oss(`${path}/signeds3upload`), {
      uploadKey: signed.uploadKey,
    });
  }
  async download(key: string): Promise<Buffer> {
    const signed = signedDownload.parse(
      await this.client.request('GET', this.client.oss(`${this.path(key)}/signeds3download`)),
    );
    if (signed.status !== 'complete' || !signed.url)
      throw new AppError(404, 'OUTPUT_NOT_AVAILABLE', 'The APS output is not complete.');
    const trustedUrl = trustedSignedUrl(signed.url);
    let r: Response;
    try {
      r = await fetch(trustedUrl, { redirect: 'error', signal: AbortSignal.timeout(30000) });
    } catch {
      throw new AppError(502, 'APS_DOWNLOAD_FAILED', 'S3 download failed.');
    }
    if (!r.ok)
      throw new AppError(502, 'APS_DOWNLOAD_FAILED', `S3 download returned HTTP ${r.status}.`);
    if (Number(r.headers.get('content-length') ?? 0) > 50_000_000)
      throw new AppError(502, 'APS_OUTPUT_TOO_LARGE', 'APS output exceeds 50 MB.');
    const data = Buffer.from(await r.arrayBuffer());
    if (data.length > 50_000_000)
      throw new AppError(502, 'APS_OUTPUT_TOO_LARGE', 'APS output exceeds 50 MB.');
    return data;
  }
  async exists(key: string): Promise<boolean> {
    const value = await this.client.request(
      'GET',
      this.client.oss(`${this.path(key)}/details`),
      undefined,
      true,
    );
    return value !== null;
  }
  async remove(key: string): Promise<void> {
    await this.client.request('DELETE', this.client.oss(this.path(key)));
  }
}
