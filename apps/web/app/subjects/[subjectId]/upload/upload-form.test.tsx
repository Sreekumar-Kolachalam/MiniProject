import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadForm } from "./upload-form";

const upload = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: { from: () => ({ upload }) },
    auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
  }),
}));
const registerPaper = vi.fn();
vi.mock("@/lib/ai", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai")>()),
  registerPaper: (...args: unknown[]) => registerPaper(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SUBJECT = "00000000-0000-0000-0000-000000000004";

function pick(file: File) {
  fireEvent.change(screen.getByLabelText(/Question paper/), { target: { files: [file] } });
}

describe("UploadForm", () => {
  it("asks for a file and a valid year before uploading", () => {
    render(<UploadForm subjectId={SUBJECT} />);
    fireEvent.change(screen.getByLabelText("Exam year"), { target: { value: "1990" } });
    fireEvent.click(screen.getByRole("button", { name: "Upload paper" }));
    expect(screen.getByText("Choose a PDF, JPG or PNG file")).toBeTruthy();
    expect(screen.getByText("Year must be 2000 or later")).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it("rejects a file that is not really a PDF/JPG/PNG", async () => {
    render(<UploadForm subjectId={SUBJECT} />);
    pick(new File(["just text"], "paper.pdf", { type: "application/pdf" }));
    fireEvent.click(screen.getByRole("button", { name: "Upload paper" }));
    expect(await screen.findByText("Only PDF, JPG or PNG files are accepted")).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads to <subject>/<sha256>.pdf, registers it and shows the status", async () => {
    upload.mockResolvedValue({ error: null });
    registerPaper.mockResolvedValue({ paper_id: "p1", status: "queued", duplicate: false });
    render(<UploadForm subjectId={SUBJECT} />);
    pick(new File(["%PDF-1.7 paper"], "paper.pdf"));
    fireEvent.click(screen.getByRole("button", { name: "Upload paper" }));

    await waitFor(() => expect(registerPaper).toHaveBeenCalledTimes(1));
    const [path] = upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${SUBJECT}/[0-9a-f]{64}\\.pdf$`));
    expect(registerPaper.mock.calls[0][1]).toMatchObject({
      subject_id: SUBJECT,
      exam_type: "regular",
      share: true,
      file_path: path,
    });
    expect(await screen.findByText(/Paper uploaded/)).toBeTruthy();
  });

  it("treats 'already exists' in storage as a duplicate, not an error", async () => {
    upload.mockResolvedValue({ error: { message: "The resource already exists", statusCode: "409" } });
    registerPaper.mockResolvedValue({ paper_id: "p1", status: "done", duplicate: true });
    render(<UploadForm subjectId={SUBJECT} />);
    pick(new File(["%PDF-1.7 paper"], "paper.pdf"));
    fireEvent.click(screen.getByRole("button", { name: "Upload paper" }));
    expect(await screen.findByText(/We already had this paper/)).toBeTruthy();
  });
});
