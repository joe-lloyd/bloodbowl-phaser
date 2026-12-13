import "node:zlib";

declare module "node:zlib" {
  export function zstdCompressSync(
    buffer: Uint8Array,
    options?: { params?: Readonly<Record<number, number>> }
  ): Buffer;
  export function zstdCompress(
    buffer: Uint8Array,
    options: { params?: Readonly<Record<number, number>>; pledgedSrcSize?: number },
    callback: (error: Error | null, result: Buffer) => void
  ): void;
}
