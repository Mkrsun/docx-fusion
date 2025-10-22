import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import type { FusionRun } from "./core/types.js";
import { FusionService } from "./core/FusionService.js";
import { createFileLogger } from "./util/log.js";

/**
 * Función principal que ejecuta la fusión de DOCX
 */
export async function fuseDocx(run: FusionRun): Promise<void> {
  // Crear directorios de salida
  const logsDir = "logs";
  await mkdir(logsDir, { recursive: true });

  if (run.checkpointsDir) {
    await mkdir(run.checkpointsDir, { recursive: true });
  }

  // Nombre base para archivos de log
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const logFile = path.join(logsDir, `fusion-${timestamp}.log`);

  // Crear logger
  const log = createFileLogger(run.options?.verbose ? "debug" : "info", logFile);

  log.info({
    inputs: run.inputs,
    output: run.output,
    options: run.options
  }, "🚀 Iniciando fusión de documentos DOCX");

  // Crear servicio de fusión
  const service = new FusionService(log, {
    verbose: run.options?.verbose ?? false,
    insertSectionBreaks: run.options?.insertSectionBreaks ?? false,
    insertPageBreaks: run.options?.insertPageBreaks ?? true
  });

  // Ejecutar fusión
  const report = await service.fuse(run.inputs, run.output);

  // Guardar reporte
  await writeFile(run.report, JSON.stringify(report, null, 2), "utf8");

  // Mostrar resumen en consola
  console.log("\n" + "=".repeat(80));
  console.log("✅ FUSIÓN COMPLETADA");
  console.log("=".repeat(80));
  console.log(`📂 Documentos fusionados: ${report.stats.documentsCount}`);
  console.log(`📄 Párrafos totales: ${report.stats.totalParagraphs}`);
  console.log(`🔤 Runs totales: ${report.stats.totalRuns}`);
  console.log(`🎨 Estilos reconciliados: ${report.stats.stylesReconciled}`);
  console.log(`🔢 Numeraciones reconciliadas: ${report.stats.numberingsReconciled}`);
  console.log(`🖼️  Archivos de media: ${report.stats.mediaFilesCopied}`);
  console.log(`⏱️  Duración: ${report.durationMs}ms`);
  console.log(`📁 Salida: ${run.output}`);
  console.log(`📋 Reporte: ${run.report}`);
  console.log(`📝 Log: ${logFile}`);

  if (report.warnings.length > 0) {
    console.log(`\n⚠️  Warnings (${report.warnings.length}):`);
    report.warnings.slice(0, 5).forEach(w => console.log(`   - ${w}`));
    if (report.warnings.length > 5) {
      console.log(`   ... y ${report.warnings.length - 5} más (ver reporte)`);
    }
  }

  if (report.errors.length > 0) {
    console.log(`\n❌ Errores (${report.errors.length}):`);
    report.errors.forEach(e => console.log(`   - ${e}`));
  }

  console.log("=".repeat(80) + "\n");

  log.info({ report: run.report, logFile }, "✅ Fusión terminada exitosamente");
}
