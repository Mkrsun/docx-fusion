import type { Logger } from "../util/log.js";

/**
 * Reconciliador de archivos de media
 * Renombra archivos de media para evitar colisiones
 *
 * Estrategia:
 * - Archivos de media se renombran con prefijo del documento: doc1_image1.png, doc2_image1.png
 * - Se mantiene el mapeo original -> nuevo para actualizar referencias
 */
export class MediaReconciler {
  private seenMedia = new Map<string, Buffer>();

  constructor(private log: Logger) {}

  /**
   * Reconcilia archivos de media de un documento
   */
  reconcile(
    media: Map<string, Buffer>,
    docIndex: number
  ): {
    mediaMap: Map<string, string>;
    reconciledMedia: Map<string, Buffer>;
  } {
    this.log.info({ docIndex, count: media.size }, `🖼️  Reconciliando media del documento [${docIndex}]`);

    const mediaMap = new Map<string, string>();
    const reconciledMedia = new Map<string, Buffer>();

    if (media.size === 0) {
      this.log.debug({ docIndex }, "No hay archivos de media que reconciliar");
      return { mediaMap, reconciledMedia };
    }

    const prefix = docIndex === 0 ? "" : `doc${docIndex + 1}_`;

    for (const [originalPath, buffer] of media.entries()) {
      // Extraer nombre del archivo: word/media/image1.png -> image1.png
      const filename = originalPath.split("/").pop();
      if (!filename) {
        this.log.warn({ docIndex, originalPath }, "Archivo de media sin nombre válido");
        continue;
      }

      // Generar nuevo nombre con prefijo
      const newFilename = prefix + filename;
      const newPath = `word/media/${newFilename}`;

      mediaMap.set(originalPath, newPath);
      reconciledMedia.set(newPath, buffer);
      this.seenMedia.set(newPath, buffer);

      this.log.debug({
        docIndex,
        originalPath,
        newPath,
        size: buffer.length
      }, `Media reconciliado: ${originalPath} -> ${newPath}`);
    }

    this.log.info({
      docIndex,
      reconciledCount: reconciledMedia.size
    }, `✅ Media reconciliado del documento [${docIndex}]`);

    return {
      mediaMap,
      reconciledMedia
    };
  }

  /**
   * Obtiene todos los archivos de media reconciliados
   */
  getAllMedia(): Map<string, Buffer> {
    return new Map(this.seenMedia);
  }
}
