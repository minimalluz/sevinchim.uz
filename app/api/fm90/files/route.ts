import { listFm90 } from "@/lib/fm90";
import { apiGuard as guard } from "@/lib/fm90api";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * FM 90.8 ёзувлари рўйхати (бошқа лойиҳа учун).
 *   curl -H "Authorization: Bearer <калит>" https://sevinchim.uz/api/fm90/files
 * Фақат тугаган ёзувлар (ҳозир ёзилаётгани кирмайди), эскилари олдин.
 */
export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const files = (await listFm90()).sort((a, b) => a.startedAt - b.startedAt);
  return Response.json(
    {
      count: files.length,
      totalBytes: files.reduce((s, f) => s + f.size, 0),
      files: files.map((f) => ({
        name: f.name,
        size: f.size,
        durationSec: f.duration,
        startedAt: new Date(f.startedAt).toISOString(),
        url: `${SITE_URL}/api/fm90/files/${encodeURIComponent(f.name)}`,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
