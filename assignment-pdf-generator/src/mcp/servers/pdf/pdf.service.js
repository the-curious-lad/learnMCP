import fs from "node:fs";
import PDFDocument from "pdfkit";
import { prepareOutputFile } from "../filesystem/storage.service.js";

/**
 * Formats question numbers without duplicating a leading "Q" (e.g. "Q1" stays "Q1", "A" becomes "QA").
 */
function formatQuestionHeading(questionNumber, questionText) {
  const rawNum = String(questionNumber ?? "").trim();
  const label = !rawNum
    ? "Question"
    : /^q[\s\d]/i.test(rawNum)
      ? rawNum
      : `Q${rawNum}`;

  return `${label}. ${String(questionText ?? "").trim()}`;
}

/**
 * Renders structured assignment Q&A data into a PDF inside storage/output/<userId>/.
 */
export async function createPdf(
  assignmentJson,
  assignmentName,
  userId = "default"
) {
  const data =
    typeof assignmentJson === "string"
      ? JSON.parse(assignmentJson)
      : assignmentJson;

  const answersList = Array.isArray(data?.answers) ? data.answers : [];
  if (answersList.length === 0) {
    throw new Error("No answers provided to generate PDF.");
  }

  const resolvedTitle =
    String(assignmentName || data?.title || "").trim() || "Untitled Assignment";

  const { filePath, fileName, folder } = await prepareOutputFile({
    assignmentName: resolvedTitle,
    userId,
  });

  try {
    await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(filePath);

      doc.on("error", (err) => {
        stream.destroy();
        reject(err);
      });
      stream.on("error", reject);
      stream.on("finish", resolve);

      doc.pipe(stream);

      doc
        .font("Helvetica-Bold")
        .fontSize(18)
        .text(resolvedTitle, { align: "center" });
      doc.moveDown(1.5);

      for (const item of answersList) {
        doc
          .font("Helvetica-Bold")
          .fontSize(12)
          .text(formatQuestionHeading(item.question_number, item.question));

        doc.moveDown(0.4);

        doc
          .font("Helvetica")
          .fontSize(11)
          .text(String(item.answer ?? "").trim(), {
            align: "justify",
            lineGap: 3,
          });

        if (Array.isArray(item.sources) && item.sources.length > 0) {
          doc.moveDown(0.4);
          doc.font("Helvetica-Oblique").fontSize(9).fillColor("#4B5563");
          const sourceUrls = item.sources
            .map((s) => s?.url)
            .filter(Boolean)
            .join(", ");
          if (sourceUrls) {
            doc.text(`Sources: ${sourceUrls}`);
          }
          doc.fillColor("#000000");
        }

        doc.moveDown(1.2);
      }

      doc.end();
    });

    const stats = await fs.promises.stat(filePath);
    return { filePath, fileName, folder, sizeBytes: stats.size };
  } catch (error) {
    throw new Error(`Failed to create PDF: ${error.message}`);
  }
}
