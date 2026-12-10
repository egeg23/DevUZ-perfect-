/**
 * DevUz CallHelper — сценарий из файла (логика — script-import.ts): текст из
 * файла и модель. PDF читает тот же pdf.js, что резюме (lib/hiring/pdf.ts),
 * без внешних ресурсов. Расход модели пишется в model_usage с меткой
 * «callhelper», как чтение сайта.
 */
import { pdfText } from "@/lib/hiring/pdf";
import { modelTroubleSays } from "@/lib/model-trouble";
import { anthropic } from "@/lib/model-road";
import { collectOpenAi, useOpenAi } from "@/lib/callhelper/openai-model";
import {
  CALLHELPER_IMPORT_MODEL,
  IMPORT_SYSTEM,
  IMPORT_TEXT_MIN,
  ImportError,
  checkImport,
  docxText,
  importJson,
  importPrompt,
  plainText,
  xlsxText,
  type FileKind,
  type ImportResult,
} from "@/lib/callhelper/script-import";

export type ImportReply = ImportResult | { error: "file_bad" | "file_empty" | "import_down" };

export type AskImport = (prompt: string) => Promise<string | null>;

const askModel: AskImport = async (prompt) => {
  if (useOpenAi()) return collectOpenAi("import", IMPORT_SYSTEM, prompt, 8000, 60_000);
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const response = await anthropic("callhelper").messages.create({
      model: CALLHELPER_IMPORT_MODEL,
      // 12 этапов и 20 возражений с ответами по-русски — до 7 000 токенов.
      max_tokens: 8000,
      system: IMPORT_SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal") return null;
    return response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (error) {
    console.error("CallHelper: файл сценария не разобран —", modelTroubleSays(error));
    return null;
  }
};

/** Текст файла по его виду. Битый файл — ImportError("file_bad"). */
export async function fileText(bytes: Uint8Array, kind: FileKind): Promise<string> {
  if (kind === "docx") return docxText(bytes);
  if (kind === "xlsx") return xlsxText(bytes);
  if (kind === "txt") return plainText(bytes);
  try {
    const copy = new Uint8Array(bytes);
    return (await pdfText(copy.buffer)).text;
  } catch {
    throw new ImportError("file_bad");
  }
}

export async function importScriptFile(bytes: Uint8Array, kind: FileKind, name: string, ask: AskImport = askModel): Promise<ImportReply> {
  let text: string;
  try {
    text = await fileText(bytes, kind);
  } catch (error) {
    return { error: error instanceof ImportError ? error.code : "file_bad" };
  }
  if (text.replace(/\s+/g, " ").trim().length < IMPORT_TEXT_MIN) return { error: "file_empty" };
  const answer = await ask(importPrompt(text, name));
  if (!answer) return { error: "import_down" };
  const parsed = importJson(answer);
  if (!parsed) return { error: "import_down" };
  return checkImport(parsed, text) ?? { error: "file_empty" };
}
