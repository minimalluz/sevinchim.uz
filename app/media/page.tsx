import { permanentRedirect } from "next/navigation";

/** Медиа «Мен ҳақимда» саҳифасига кўчирилди — эски ҳаволалар ишлайверади */
export default function MediaPage() {
  permanentRedirect("/haqida#media");
}
