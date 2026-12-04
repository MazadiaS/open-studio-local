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

export function videoKey(userId: string, generationId: string) {
  return `videos/${userId}/${generationId}.mp4`
}

export async function putVideo(key: string, body: Uint8Array, contentType: string) {
  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  )
}

export async function deleteVideo(key: string) {
  await getClient().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }))
}

/**
 * A short-lived link to a stored video. The bucket is private, so every read
 * goes through one of these; `downloadAs` makes the browser save the file.
 */
export function signVideoUrl(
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
