/** Optional raster artwork adapter. No provider is registered by default. */
export interface TextileImageProvider {
  readonly id: string;
  generate(input: {
    prompt: string;
    referenceImage?: string;
    width: number;
    height: number;
    seed: number;
  }): Promise<{
    mimeType: 'image/png' | 'image/webp';
    base64: string;
    width: number;
    height: number;
  }>;
}
