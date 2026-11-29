import path from "node:path";
import { isAdmin } from "@/lib/auth";
import { ATTACH_DIR, getFeedback } from "@/lib/feedback";
import { serveFile } from "@/lib/serveFile";

export const dynamic = "force-dynamic";

/** Мурожаатга илова қилинган расм — фақат админга */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new Response("Рухсат йўқ", { status: 403 });
  const { id } = await params;
  const f = /^\d+$/.test(id) ? getFeedback(Number(id)) : undefined;
  if (!f?.attachment || !/^[\w.-]+$/.test(f.attachment)) return new Response("Топилмади", { status: 404 });
  const res = await serveFile(req, path.join(ATTACH_DIR, f.attachment), f.attachment_type || "application/octet-stream", { cache: "private, no-store" });
  if (f.attachment_type !== "application/pdf") res.headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.headers.set("Content-Disposition", "inline");
  return res;
}
