/** Parameters required to upload a file to storage. */
export interface UploadParams {
  /** File content as a Buffer. */
  buffer: Buffer
  /** Storage key (path) where the file will be stored. Format: `events/{eventId}/photos/{uuid}.{ext}` */
  key: string
  /** MIME type of the file (e.g., `image/jpeg`). */
  contentType: string
}

/** Result returned after a successful upload. */
export interface UploadResult {
  /** Storage key where the file was stored. */
  key: string
  /** Public URL to access the file (via CDN if configured). */
  url: string
}

/** Parameters required to generate a presigned URL. */
export interface PresignedUrlParams {
  /** Storage key (path) where the file will be uploaded. */
  key: string
  /** MIME type of the file (e.g., `image/jpeg`). */
  contentType: string
  /** URL expiration time in seconds. */
  expiresIn: number
}

/** Result returned after generating a presigned URL. */
export interface PresignedUrlResult {
  /** Presigned URL for uploading the file directly to storage. */
  url: string
  /** Storage key the URL is scoped to. */
  objectKey: string
  /** Expiration time in seconds. */
  expiresIn: number
}

/**
 * Port interface for storage operations.
 * Abstracts the underlying storage provider (Backblaze B2, S3, etc.)
 * so it can be swapped without changing business logic.
 */
/** Parameters required to generate a presigned download URL. */
export interface PresignedDownloadParams {
  /** Storage key (path) of the file to download. */
  key: string
  /** Filename for the Content-Disposition: attachment header. Omit to skip disposition (inline access). */
  filename?: string
  /** URL expiration time in seconds (default: 3600). */
  expiresIn?: number
  /** Moment the signature is dated (default: now). A fixed date makes repeated calls return the same URL. */
  signingDate?: Date
}

export interface IStorageAdapter {
  /** Uploads a file to storage and returns the storage key and public URL. */
  upload(params: UploadParams): Promise<UploadResult>

  /** Reads a stored object back into memory. */
  download(key: string): Promise<Buffer>

  /** Reads a stored object back into memory, or returns `null` when no object has that key. Any other failure throws, so a storage outage is never read as "absent". */
  downloadIfExists(key: string): Promise<Buffer | null>

  /** Generates a presigned URL for direct browser upload to storage. */
  getPresignedUrl(params: PresignedUrlParams): Promise<PresignedUrlResult>

  /** Generates a presigned URL for downloading/accessing a file. Includes Content-Disposition: attachment when filename is provided. */
  getPresignedDownloadUrl(params: PresignedDownloadParams): Promise<string>

  /** Constructs the public URL for a given storage key. */
  getPublicUrl(key: string): string

  /** Deletes a file from storage by its storage key. */
  delete(key: string): Promise<void>
}

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER')
