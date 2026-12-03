import { z } from "zod";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export type FileKind = "pdf" | "jpg" | "png";

export const CONTENT_TYPES: Record<FileKind, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
};

const MAGIC: [number[], FileKind][] = [
  [[0x25, 0x50, 0x44, 0x46, 0x2d], "pdf"], // %PDF-
  [[0xff, 0xd8, 0xff], "jpg"],
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "png"],
];

/** What the file really is, from its first bytes (not its name). */
export function sniffFileKind(bytes: Uint8Array): FileKind | null {
  for (const [magic, kind] of MAGIC) {
    if (magic.every((b, i) => bytes[i] === b)) return kind;
  }
  return null;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Storage path: <subject_id>/<sha256>.<ext>. Same file -> same path -> stored once. */
export function uploadPath(subjectId: string, hash: string, kind: FileKind): string {
  return `${subjectId}/${hash}.${kind}`;
}

const thisYear = new Date().getFullYear();

export const uploadFormSchema = z.object({
  year: z.coerce
    .number({ error: "Enter the exam year" })
    .int("Enter the exam year")
    .min(2000, "Year must be 2000 or later")
    .max(thisYear + 1, `Year can't be after ${thisYear + 1}`),
  examType: z.enum(["regular", "makeup", "model"], { error: "Choose the exam type" }),
  share: z.boolean(),
});
export type UploadFormInput = z.infer<typeof uploadFormSchema>;

/** Checks we can do before reading the file. Returns an error message or null. */
export function checkFileBasics(file: File | null | undefined): string | null {
  if (!file) return "Choose a PDF, JPG or PNG file";
  if (file.size === 0) return "That file is empty";
  if (file.size > MAX_UPLOAD_BYTES) return "File is larger than 15 MB";
  return null;
}

export type Prepared = { kind: FileKind; hash: string; path: string; contentType: string };

/** Read the file, check its real type and compute the storage path. */
export async function prepareUpload(file: File, subjectId: string): Promise<Prepared | string> {
  const basics = checkFileBasics(file);
  if (basics) return basics;
  const buffer = await file.arrayBuffer();
  const kind = sniffFileKind(new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)));
  if (!kind) return "Only PDF, JPG or PNG files are accepted";
  const hash = await sha256Hex(buffer);
  return { kind, hash, path: uploadPath(subjectId, hash, kind), contentType: CONTENT_TYPES[kind] };
}

/** What a student can upload from Search, and where each one's form lives. */
export type UploadChoice = "notes" | "paper";

export function uploadHref(choice: UploadChoice, subjectId: string): string {
  const base = `/subjects/${encodeURIComponent(subjectId)}`;
  return choice === "notes" ? `${base}/notes?tab=share` : `${base}/upload`;
}
