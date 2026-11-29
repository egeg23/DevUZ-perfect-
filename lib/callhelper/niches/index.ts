import { AUTO_NEW, AUTO_USED, BANKRUPTCY, INSURANCE, LAWYER, LEASING } from "@/lib/callhelper/niches/auto-money";
import { CHECKUP, EXAM_PREP, MORTGAGE, ONLINE_SCHOOL, REHAB, TRAVEL } from "@/lib/callhelper/niches/care-edu";
import { ABROAD_ESTATE, COUNTRY_HOUSE, KITCHENS, NEWBUILD, RENOVATION, WINDOWS } from "@/lib/callhelper/niches/estate";
import { COSMETOLOGY, HAIR_TRANSPLANT, IVF, ORTHODONTICS, PLASTIC, VISION } from "@/lib/callhelper/niches/med-beauty";
import { IMPLANTS } from "@/lib/callhelper/niches/med-dental";
import { ENGINEERING, FITNESS, FRANCHISE, FREIGHT, WEBSITES } from "@/lib/callhelper/niches/service-b2b";
import { NICHE_GROUPS, type NicheTemplate } from "@/lib/callhelper/niches/types";

export { NICHE_GROUPS, type NicheTemplate };

/**
 * Тридцать готовых сценариев: ниши, где у колл-центра дорогой клиент (чек,
 * повторные покупки) и решение принимается в разговоре. Порядок — как в выборе:
 * по группам, внутри группы — по тому, как часто ниша звонит.
 */
export const NICHES: readonly NicheTemplate[] = [
  AUTO_NEW,
  AUTO_USED,
  LEASING,
  IMPLANTS,
  ORTHODONTICS,
  PLASTIC,
  COSMETOLOGY,
  HAIR_TRANSPLANT,
  IVF,
  VISION,
  CHECKUP,
  REHAB,
  NEWBUILD,
  COUNTRY_HOUSE,
  ABROAD_ESTATE,
  RENOVATION,
  WINDOWS,
  KITCHENS,
  ENGINEERING,
  INSURANCE,
  MORTGAGE,
  BANKRUPTCY,
  LAWYER,
  ONLINE_SCHOOL,
  EXAM_PREP,
  TRAVEL,
  FITNESS,
  FRANCHISE,
  FREIGHT,
  WEBSITES,
];

export const nicheByKey = (key: string | null | undefined): NicheTemplate | null => (key ? (NICHES.find((n) => n.key === key) ?? null) : null);
export const nicheKnown = (key: string): boolean => !!nicheByKey(key);
