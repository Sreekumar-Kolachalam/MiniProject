import { describe, expect, it } from "vitest";

import {
  checkFileBasics,
  uploadHref,
  MAX_UPLOAD_BYTES,
  prepareUpload,
  sha256Hex,
  sniffFileKind,
  uploadFormSchema,
  uploadPath,
} from "./upload";

const SUBJECT = "00000000-0000-0000-0000-000000000004";
const bytes = (...b: number[]) => new Uint8Array(b);

describe("sniffFileKind", () => {
  it("recognises PDF, JPG and PNG by their first bytes", () => {
    expect(sniffFileKind(new TextEncoder().encode("%PDF-1.7"))).toBe("pdf");
    expect(sniffFileKind(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffFileKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
  });
  it("rejects anything else, even if named .pdf", () => {
    expect(sniffFileKind(new TextEncoder().encode("MZ exe"))).toBeNull();
    expect(sniffFileKind(bytes())).toBeNull();
  });
});

describe("sha256Hex", () => {
  it("matches the known SHA-256 of 'abc'", async () => {
    const data = new TextEncoder().encode("abc");
    expect(await sha256Hex(data.buffer as ArrayBuffer)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("uploadPath", () => {
  it("is <subject>/<hash>.<ext>", () => {
    expect(uploadPath(SUBJECT, "ab", "pdf")).toBe(`${SUBJECT}/ab.pdf`);
  });
});

describe("checkFileBasics", () => {
  it("needs a non-empty file up to 15 MB", () => {
    expect(checkFileBasics(null)).toBe("Choose a PDF, JPG or PNG file");
    expect(checkFileBasics(new File([], "a.pdf"))).toBe("That file is empty");
    const big = { size: MAX_UPLOAD_BYTES + 1 } as File;
    expect(checkFileBasics(big)).toBe("File is larger than 15 MB");
    expect(checkFileBasics(new File(["%PDF-"], "a.pdf"))).toBeNull();
  });
});

describe("prepareUpload", () => {
  it("returns the path for a real PDF", async () => {
    const result = await prepareUpload(new File(["%PDF-1.7 paper"], "x.pdf"), SUBJECT);
    expect(typeof result).toBe("object");
    if (typeof result === "string") return;
    expect(result.kind).toBe("pdf");
    expect(result.contentType).toBe("application/pdf");
    expect(result.path).toMatch(new RegExp(`^${SUBJECT}/[0-9a-f]{64}\\.pdf$`));
  });
  it("rejects a renamed non-PDF", async () => {
    expect(await prepareUpload(new File(["hello"], "notes.pdf"), SUBJECT)).toBe(
      "Only PDF, JPG or PNG files are accepted",
    );
  });
});

describe("uploadFormSchema", () => {
  it("accepts a normal paper", () => {
    expect(uploadFormSchema.parse({ year: "2024", examType: "regular", share: true })).toEqual({
      year: 2024,
      examType: "regular",
      share: true,
    });
  });
  it.each([
    [{ year: "1999", examType: "regular", share: true }, "Year must be 2000 or later"],
    [{ year: "", examType: "regular", share: true }, "Year must be 2000 or later"],
    [{ year: "2024", examType: "", share: true }, "Choose the exam type"],
  ])("rejects %o", (input, message) => {
    const result = uploadFormSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(message);
  });
});

describe("uploadHref (upload from Search)", () => {
  it("sends notes to the share tab and papers to the paper upload", () => {
    expect(uploadHref("notes", "s1")).toBe("/subjects/s1/notes?tab=share");
    expect(uploadHref("paper", "s1")).toBe("/subjects/s1/upload");
  });
});
