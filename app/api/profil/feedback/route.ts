import { currentUser, UserError } from "@/lib/users";
import { ATTACH_MAX, createFeedback } from "@/lib/feedback";

export const dynamic = "force-dynamic";

/** Тингловчи мурожаат юборади (фақат тизимга кирган) */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "Рухсат йўқ" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Аввал тизимга киринг" }, { status: 401 });
  try {
    if (Number(req.headers.get("content-length") || 0) > ATTACH_MAX + 64 * 1024) throw new UserError("Расм 5 МБ дан катта бўлмасин");
    const fd = await req.formData();
    const f = fd.get("file");
    const file = f instanceof File && f.size > 0 ? Buffer.from(await f.arrayBuffer()) : null;
    const id = await createFeedback(
      user,
      { kind: String(fd.get("kind") ?? ""), subject: String(fd.get("subject") ?? ""), body: String(fd.get("body") ?? "") },
      file,
    );
    return Response.json({ ok: true, id });
  } catch (e) {
    const msg = e instanceof UserError ? e.message : (console.error("[feedback]", e), "Юбориб бўлмади. Қайта уриниб кўринг.");
    return Response.json({ error: msg }, { status: 400 });
  }
}
