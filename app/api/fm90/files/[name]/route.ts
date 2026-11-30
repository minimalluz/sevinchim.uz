import path from "node:path";
import { FM90_DIR } from "@/lib/recorder";
import { FM90_NAME, deleteFm90 } from "@/lib/fm90";
import { serveFile } from "@/lib/serveFile";
import { audit } from "@/lib/db";
import { apiGuard as guard, clientIpOf } from "@/lib/fm90api";

export const dynamic = "force-dynamic";

/**
 * Битта FM 90.8 ёзувини юклаб олиш (Range қўллаб-қувватланади — узилса давом этади):
 *   curl -H "Authorization: Bearer <калит>" -C - -O https://sevinchim.uz/api/fm90/files/FM90_2026-12-01_07-00.mp3
 * Юклаб олингач серверда ўчириш (ихтиёрий):
 *   curl -X DELETE -H "Authorization: Bearer <калит>" https://sevinchim.uz/api/fm90/files/FM90_2026-12-01_07-00.mp3
 */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const { name } = await params;
  if (!FM90_NAME.test(name)) return Response.json({ error: "Топилмади" }, { status: 404 });
  return serveFile(req, path.join(FM90_DIR, name), "audio/mpeg", { cache: "private, no-store", download: name });
}

export { GET as HEAD };

export async function DELETE(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const { name } = await params;
  if (!FM90_NAME.test(name)) return Response.json({ error: "Топилмади" }, { status: 404 });
  try {
    await deleteFm90(name);
  } catch {
    return Response.json({ error: "Топилмади" }, { status: 404 });
  }
  audit("api", "fm90.delete", name, null, clientIpOf(req));
  return Response.json({ ok: true, deleted: name });
}
