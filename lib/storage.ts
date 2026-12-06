import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

let client: S3Client | undefined

/** The Railway bucket, an S3-compatible store. Credentials come from AWS_* env. */
function getClient() {
  return (client ??= new S3Client({
    endpoint: process.env.AWS_ENDPOINT_URL,
    region: process.env.AWS_DEFAULT_REGION ?? "auto",
  }))
}

function bucket() {
  const name = process.env.AWS_S3_BUCKET_NAME
  if (!name) throw new Error("AWS_S3_BUCKET_NAME is not set.")
  return name
}

const EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
}

export function extensionFor(contentType: string) {
  return EXTENSIONS[contentType.split(";")[0].trim()] ?? "bin"
}

/** Where an organization's uploads live. Requests may only reference these. */
export function uploadPrefix(orgId: string) {
  return `uploads/${orgId}/`
}

export function outputKey(
  orgId: string,
  generationId: string,
  index: number,
  contentType: string
) {
  return `generations/${orgId}/${generationId}/${index}.${extensionFor(contentType)}`
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  )
}

export async function deleteObject(key: string) {
  await getClient().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }))
}

/**
 * A short-lived link to a stored file. The bucket is private, so every read,
 * ours and the model providers', goes through one of these; `downloadAs`
 * makes the browser save the file.
 */
export function signUrl(
  key: string,
  { expiresIn, downloadAs }: { expiresIn: number; downloadAs?: string }
) {
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: downloadAs
        ? `attachment; filename="${downloadAs}"`
        : undefined,
    }),
    { expiresIn }
  )
}
