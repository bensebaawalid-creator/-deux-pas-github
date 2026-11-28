// Numéros d'urgence français. Fonctionne hors connexion (page précachée).
import { ExternalLink, MessageSquareText, Phone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, Notice, Page, PageHeader } from "../components/ui.tsx";

const NUMBERS = [
  { n: "115", title: "emergency.n115", desc: "emergency.n115Desc" },
  { n: "15", title: "emergency.n15", desc: "emergency.n15Desc" },
  { n: "112", title: "emergency.n112", desc: "emergency.n112Desc" },
  { n: "114", title: "emergency.n114", desc: "emergency.n114Desc" },
] as const;

export default function EmergencyPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("emergency.title")} />
      <Page className="space-y-4">
        <Notice tone="warn" role="note">{t("emergency.notice")}</Notice>
        <ul className="space-y-3">
          {NUMBERS.map((x) => (
            <li key={x.n}>
              <Card className="space-y-3">
                <div className="flex items-start gap-4">
                  <span className="font-display text-4xl font-extrabold text-forest" dir="ltr">{x.n}</span>
                  <div>
                    <h2 className="text-lg font-bold">{t(x.title)}</h2>
                    <p className="text-sm text-muted">{t(x.desc)}</p>
                    <p className="mt-1 text-xs font-semibold text-muted">{t("emergency.free")}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${x.n}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-forest px-5 font-semibold text-white">
                    <Phone aria-hidden className="size-5" /> {t("emergency.call", { n: x.n })}
                  </a>
                  {x.n === "114" && (
                    <>
                      <a href="sms:114" className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-4 font-semibold text-forest ring-1 ring-inset ring-forest/30">
                        <MessageSquareText aria-hidden className="size-5" /> {t("emergency.sms")}
                      </a>
                      <a href="https://www.info.urgence114.fr/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-4 font-semibold text-forest ring-1 ring-inset ring-forest/30">
                        <ExternalLink aria-hidden className="size-5" /> {t("emergency.site114")}
                      </a>
                    </>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </Page>
    </>
  );
}
