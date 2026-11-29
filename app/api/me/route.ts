import { currentUser, isPremium } from "@/lib/users";
import { unseenReplies } from "@/lib/feedback";

export const dynamic = "force-dynamic";

/** Сайт қобиғи учун: ким кирган ва Premium'ми (саҳифалар кэшланади, шу сабаб алоҳида) */
export async function GET() {
  const u = await currentUser();
  // unread — мурожаатларга кўрилмаган жавоблар сони (менюдаги «Профил» белгиси учун)
  const body = u ? { user: { name: u.name, premium: isPremium(u), premiumUntil: u.premium_until, unread: unseenReplies(u.id) } } : { user: null };
  return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
