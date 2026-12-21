import type { Tr } from "@/lib/admin/i18n";
import type { SweepStage } from "@/lib/admin/sweep-health";

export const stageNames: Record<SweepStage, Tr> = {
  tasks: { ru: "задачи", uz: "vazifalar", pl: "zadania" },
  leads: { ru: "очередь лидов", uz: "lidlar navbati", pl: "kolejka leadów" },
  redelivery: { ru: "повторная доставка карточек", uz: "kartalarni qayta yetkazish", pl: "ponowna wysyłka kart" },
  reminders: { ru: "напоминания по лидам", uz: "lidlar bo‘yicha eslatmalar", pl: "przypomnienia o leadach" },
  touches: { ru: "касания", uz: "aloqalar", pl: "kontakty" },
  scout: { ru: "скаут", uz: "skaut", pl: "skaut" },
};
export const warning: Tr = {
  ru: "При последнем запуске возникли ошибки.",
  uz: "Oxirgi ishga tushirishda xatoliklar yuz berdi.",
  pl: "Podczas ostatniego uruchomienia wystąpiły błędy.",
};
