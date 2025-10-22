#!/usr/bin/env node
import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import { fuseDocx } from "./index.js";
import { existsSync } from "fs";

yargs(hideBin(process.argv))
  .command(
    "fuse",
    "Fusiona múltiples archivos DOCX en uno solo",
    (y) =>
      y
        .option("inputs", {
          alias: "i",
          type: "array",
          demandOption: true,
          describe: "Archivos .docx de entrada (en orden de fusión)"
        })
        .option("output", {
          alias: "o",
          type: "string",
          demandOption: true,
          describe: "Archivo .docx fusionado de salida"
        })
        .option("report", {
          alias: "r",
          type: "string",
          default: "fusion-report.json",
          describe: "Archivo de reporte JSON"
        })
        .option("checkpointsDir", {
          type: "string",
          describe: "Directorio para checkpoints por etapa (opcional, para debugging)"
        })
        .option("insertPageBreaks", {
          type: "boolean",
          default: true,
          describe: "Insertar saltos de página entre documentos"
        })
        .option("insertSectionBreaks", {
          type: "boolean",
          default: false,
          describe: "Insertar saltos de sección entre documentos"
        })
        .option("verbose", {
          alias: "v",
          type: "boolean",
          default: false,
          describe: "Logging detallado (debug level)"
        })
        .check((argv) => {
          // Validar que los archivos de entrada existan
          const inputs = argv.inputs as string[];
          for (const input of inputs) {
            if (!existsSync(input)) {
              throw new Error(`Archivo de entrada no encontrado: ${input}`);
            }
          }

          // Validar mínimo 2 archivos
          if (inputs.length < 2) {
            throw new Error("Se requieren al menos 2 archivos para fusionar");
          }

          return true;
        }),
    async (argv) => {
      try {
        await fuseDocx({
          inputs: argv.inputs as string[],
          output: String(argv.output),
          report: String(argv.report),
          ...(argv.checkpointsDir && { checkpointsDir: String(argv.checkpointsDir) }),
          options: {
            insertPageBreaks: Boolean(argv.insertPageBreaks),
            insertSectionBreaks: Boolean(argv.insertSectionBreaks),
            verbose: Boolean(argv.verbose)
          }
        });
        process.exit(0);
      } catch (error) {
        console.error("\n❌ Error durante la fusión:", error);
        console.error("\nDetalles:", error instanceof Error ? error.stack : String(error));
        process.exit(1);
      }
    }
  )
  .command(
    "run",
    "Alias para ejecutar fusión en modo desarrollo (con logging detallado)",
    (y) =>
      y
        .option("inputs", {
          alias: "i",
          type: "array",
          demandOption: true,
          describe: "Archivos .docx de entrada (en orden de fusión)"
        })
        .option("output", {
          alias: "o",
          type: "string",
          demandOption: true,
          describe: "Archivo .docx fusionado de salida"
        })
        .option("report", {
          alias: "r",
          type: "string",
          default: "fusion-report.json",
          describe: "Archivo de reporte JSON"
        }),
    async (argv) => {
      try {
        // Modo run siempre usa verbose
        await fuseDocx({
          inputs: argv.inputs as string[],
          output: String(argv.output),
          report: String(argv.report),
          checkpointsDir: "checkpoints", // Siempre guardar checkpoints en modo dev
          options: {
            insertPageBreaks: true,
            insertSectionBreaks: false,
            verbose: true // Siempre verbose en modo dev
          }
        });
        process.exit(0);
      } catch (error) {
        console.error("\n❌ Error durante la fusión:", error);
        console.error("\nDetalles:", error instanceof Error ? error.stack : String(error));
        process.exit(1);
      }
    }
  )
  .demandCommand(1, "Debes especificar un comando (fuse o run)")
  .strict()
  .help()
  .alias("help", "h")
  .version("1.0.0")
  .alias("version", "V")
  .epilogue(`
Ejemplos de uso:

  # Fusionar 2 documentos
  docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx

  # Fusionar 3 documentos sin saltos de página
  docx-fusion fuse -i doc1.docx doc2.docx doc3.docx -o merged.docx --insertPageBreaks false

  # Modo desarrollo (verbose + checkpoints)
  npm run run -- -i doc1.docx doc2.docx -o merged.docx

  # Desde PHP (usando proceso hijo)
  $output = shell_exec('docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx');

Para más información: https://github.com/tu-usuario/docx-fusion
`)
  .parse();
