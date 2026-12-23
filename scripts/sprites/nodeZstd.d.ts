import "node:zlib";

declare module "node:zlib" {
  export function zstdCompressSync(
    buffer: Uint8Array,
    options?: { params?: Readonly<Record<number, number>> }
  ): Buffer;
  export function zstdDecompress(buffer: Uint8Array, callback: (error: Error | null, result: Buffer) => void): void;
  export function zstdCompress(
    buffer: Uint8Array,
    options: { params?: Readonly<Record<number, number>>; pledgedSrcSize?: number },
    callback: (error: Error | null, result: Buffer) => void
  ): void;
}
