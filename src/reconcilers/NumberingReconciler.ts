import type { Logger } from "../util/log.js";
import { getChildren } from "../io/Xml.js";

/**
 * Reconciliador de numeraciones (numbering.xml)
 * Gestiona w:abstractNum y w:num para evitar conflictos de IDs
 *
 * Estrategia:
 * - abstractNumId y numId deben ser únicos globalmente
 * - Se reasignan IDs secuenciales para cada documento subsecuente
 * - Se actualizan referencias entre w:num y w:abstractNum
 */
export class NumberingReconciler {
  private nextAbstractNumId = 0;
  private nextNumId = 0;
  private seenAbstractNums = new Map<number, any>();
  private seenNums = new Map<number, any>();

  constructor(private log: Logger) {}

  /**
   * Reconcilia numeraciones de un documento
   */
  reconcile(numbering: any, docIndex: number): {
    abstractNumMap: Map<string, string>;
    numMap: Map<string, string>;
    reconciledAbstractNums: any[];
    reconciledNums: any[];
    warnings: string[];
  } {
    this.log.info({ docIndex }, `🔢 Reconciliando numeraciones del documento [${docIndex}]`);

    const abstractNumMap = new Map<string, string>();
    const numMap = new Map<string, string>();
    const warnings: string[] = [];

    if (!numbering) {
      this.log.debug({ docIndex }, "No hay numeraciones que reconciliar");
      return {
        abstractNumMap,
        numMap,
        reconciledAbstractNums: [],
        reconciledNums: [],
        warnings
      };
    }

    // xml2js devuelve un objeto con la estructura parseada
    const numberingElement = numbering["w:numbering"] || numbering;
    if (!numberingElement) {
      this.log.warn({ docIndex }, "No se encontró w:numbering en el documento");
      return {
        abstractNumMap,
        numMap,
        reconciledAbstractNums: [],
        reconciledNums: [],
        warnings
      };
    }

    const children = getChildren(numberingElement);

    const abstractNums = children.filter((n: any) => n["w:abstractNum"]);
    const nums = children.filter((n: any) => n["w:num"]);

    this.log.debug({
      docIndex,
      abstractNums: abstractNums.length,
      nums: nums.length
    }, "Estructura de numbering.xml");

    // Reconciliar abstractNums
    const reconciledAbstractNums: any[] = [];
    for (const abstractNumNode of abstractNums) {
      const abstractNum = abstractNumNode["w:abstractNum"];
      const originalId = abstractNum.$?.["w:abstractNumId"];

      if (!originalId) {
        this.log.warn({ docIndex }, "abstractNum sin ID encontrado");
        warnings.push(`Documento ${docIndex}: abstractNum sin ID`);
        continue;
      }

      const newId = this.nextAbstractNumId++;
      const newIdStr = newId.toString();
      if (abstractNum.$) {
        abstractNum.$["w:abstractNumId"] = newIdStr;
      }
      abstractNumMap.set(originalId, newIdStr);
      this.seenAbstractNums.set(Number(newId), abstractNum);
      reconciledAbstractNums.push(abstractNumNode);

      this.log.debug({
        docIndex,
        originalId,
        newId
      }, `abstractNum reconciliado: ${originalId} -> ${newId}`);
    }

    // Reconciliar nums y actualizar referencias a abstractNum
    const reconciledNums: any[] = [];
    for (const numNode of nums) {
      const num = numNode["w:num"];
      const originalNumId = num.$?.["w:numId"];

      if (!originalNumId) {
        this.log.warn({ docIndex }, "num sin ID encontrado");
        warnings.push(`Documento ${docIndex}: num sin ID`);
        continue;
      }

      // Actualizar numId
      const newNumId = String(this.nextNumId++);
      if (num.$) {
        num.$["w:numId"] = newNumId;
      }
      numMap.set(originalNumId, newNumId);

      // Actualizar referencia a abstractNumId
      const numChildren = getChildren(num);
      const abstractNumIdNode = numChildren.find((n: any) => n["w:abstractNumId"]);

      if (abstractNumIdNode) {
        const abstractNumIdElement = abstractNumIdNode["w:abstractNumId"];
        const originalAbstractRef = abstractNumIdElement.$?.["w:val"];
        const newAbstractRef = abstractNumMap.get(originalAbstractRef);

        if (newAbstractRef && abstractNumIdElement.$) {
          abstractNumIdElement.$["w:val"] = newAbstractRef;
          this.log.debug({
            docIndex,
            numId: originalNumId,
            newNumId,
            abstractRef: `${originalAbstractRef} -> ${newAbstractRef}`
          }, `num reconciliado con referencia actualizada`);
        } else {
          this.log.warn({
            docIndex,
            numId: originalNumId,
            abstractRef: originalAbstractRef
          }, "Referencia a abstractNum no encontrada en el mapeo");
          warnings.push(`Documento ${docIndex}: num ${originalNumId} referencia abstractNum inexistente ${originalAbstractRef}`);
        }
      }

      this.seenNums.set(Number(newNumId), num);
      reconciledNums.push(numNode);
    }

    this.log.info({
      docIndex,
      abstractNumsReconciled: reconciledAbstractNums.length,
      numsReconciled: reconciledNums.length
    }, `✅ Numeraciones reconciliadas del documento [${docIndex}]`);

    return {
      abstractNumMap,
      numMap,
      reconciledAbstractNums,
      reconciledNums,
      warnings
    };
  }

  /**
   * Obtiene todos los abstractNums reconciliados
   */
  getAllAbstractNums(): any[] {
    return Array.from(this.seenAbstractNums.values()).map(abstractNum => ({
      "w:abstractNum": abstractNum
    }));
  }

  /**
   * Obtiene todos los nums reconciliados
   */
  getAllNums(): any[] {
    return Array.from(this.seenNums.values()).map(num => ({ "w:num": num }));
  }
}
