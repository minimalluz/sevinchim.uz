import { publicStats } from "@/lib/hosting";

export const dynamic = "force-dynamic";

/** Очиқ статистика (FM Радио саҳифаси учун) — 5 дақиқа кэш */
export async function GET() {
  const s = await publicStats();
  return Response.json(s, { headers: { "Cache-Control": "public, max-age=300" } });
}
