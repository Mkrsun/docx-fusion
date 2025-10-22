import type { Logger } from "../util/log.js";
import { getChildren } from "../io/Xml.js";

/**
 * Reconciliador de relaciones (document.xml.rels)
 * Gestiona rIds para media, headers, footers, etc.
 *
 * Estrategia:
 * - rIds deben ser únicos dentro del documento fusionado
 * - Se reasignan rIds secuencialmente
 * - Se actualizan targets para apuntar a archivos renombrados (media, headers, footers)
 */
export class RelationshipsReconciler {
  private nextRid = 1;
  private seenRelationships = new Map<string, any>();

  constructor(private log: Logger) {}

  /**
   * Reconcilia relaciones de un documento
   */
  reconcile(
    rels: any,
    docIndex: number,
    mediaMap: Map<string, string>,
    headerMap: Map<string, string>,
    footerMap: Map<string, string>
  ): {
    ridMap: Map<string, string>;
    reconciledRels: any[];
    warnings: string[];
  } {
    this.log.info({ docIndex }, `🔗 Reconciliando relaciones del documento [${docIndex}]`);

    const ridMap = new Map<string, string>();
    const warnings: string[] = [];

    if (!rels) {
      this.log.debug({ docIndex }, "No hay relaciones que reconciliar");
      return { ridMap, reconciledRels: [], warnings };
    }

    // xml2js devuelve un objeto con la estructura parseada
    const relsElement = rels["Relationships"] || rels;
    if (!relsElement) {
      this.log.warn({ docIndex }, "No se encontró Relationships en document.xml.rels");
      return { ridMap, reconciledRels: [], warnings };
    }

    const children = getChildren(relsElement);
    const relationships = children.filter((n: any) => n["Relationship"]);

    this.log.debug({ docIndex, count: relationships.length }, "Relaciones encontradas");

    const reconciledRels: any[] = [];

    for (const relNode of relationships) {
      const rel = relNode["Relationship"];
      const originalRid = rel.$?.["Id"];
      const target = rel.$?.["Target"];
      const type = rel.$?.["Type"];

      if (!originalRid) {
        this.log.warn({ docIndex }, "Relationship sin Id encontrado");
        warnings.push(`Documento ${docIndex}: Relationship sin Id`);
        continue;
      }

      // Asignar nuevo rId
      const newRid = `rId${this.nextRid++}`;
      if (rel.$) {
        rel.$["Id"] = newRid;
      }
      ridMap.set(originalRid, newRid);

      // Actualizar target si apunta a media, header o footer
      let updatedTarget = target;

      if (target && target.startsWith("media/")) {
        const originalMediaFile = `word/${target}`;
        const newMediaFile = mediaMap.get(originalMediaFile);
        if (newMediaFile && rel.$) {
          updatedTarget = newMediaFile.replace("word/", "");
          rel.$["Target"] = updatedTarget;
          this.log.debug({
            docIndex,
            originalRid,
            newRid,
            originalTarget: target,
            newTarget: updatedTarget
          }, "Target de media actualizado");
        }
      } else if (target && target.startsWith("header")) {
        const originalHeaderFile = `word/${target}`;
        const newHeaderFile = headerMap.get(originalHeaderFile);
        if (newHeaderFile && rel.$) {
          updatedTarget = newHeaderFile.replace("word/", "");
          rel.$["Target"] = updatedTarget;
          this.log.debug({
            docIndex,
            originalRid,
            newRid,
            originalTarget: target,
            newTarget: updatedTarget
          }, "Target de header actualizado");
        }
      } else if (target && target.startsWith("footer")) {
        const originalFooterFile = `word/${target}`;
        const newFooterFile = footerMap.get(originalFooterFile);
        if (newFooterFile && rel.$) {
          updatedTarget = newFooterFile.replace("word/", "");
          rel.$["Target"] = updatedTarget;
          this.log.debug({
            docIndex,
            originalRid,
            newRid,
            originalTarget: target,
            newTarget: updatedTarget
          }, "Target de footer actualizado");
        }
      }

      this.seenRelationships.set(newRid, rel);
      reconciledRels.push(relNode);

      this.log.debug({
        docIndex,
        originalRid,
        newRid,
        type: type?.split("/").pop(),
        target: updatedTarget
      }, `Relación reconciliada: ${originalRid} -> ${newRid}`);
    }

    this.log.info({
      docIndex,
      originalCount: relationships.length,
      reconciledCount: reconciledRels.length
    }, `✅ Relaciones reconciliadas del documento [${docIndex}]`);

    return {
      ridMap,
      reconciledRels,
      warnings
    };
  }

  /**
   * Obtiene todas las relaciones reconciliadas
   */
  getAllRelationships(): any[] {
    return Array.from(this.seenRelationships.values()).map(rel => ({
      "Relationship": rel
    }));
  }
}
