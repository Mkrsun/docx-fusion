import type { Logger } from "../util/log.js";
import type { DocxStructure } from "../core/types.js";

/**
 * Reconciliador del contenido del documento (document.xml)
 * Actualiza referencias a estilos, numeraciones y relaciones
 *
 * Responsabilidad: Actualizar IDs en el contenido del documento
 */
export class DocumentReconciler {
  constructor(private log: Logger) {}

  /**
   * Actualiza referencias en el document.xml según los mapeos de IDs
   */
  updateReferences(structure: DocxStructure): any {
    this.log.info(
      { docIndex: structure.index },
      `📝 Actualizando referencias en document.xml del documento [${structure.index}]`
    );



    const document = JSON.parse(JSON.stringify(structure.document)); // Deep clone

    // Recorrer el árbol y actualizar referencias
    this.walkAndUpdate(document, structure);

    this.log.info(
      { docIndex: structure.index },
      `✅ Referencias actualizadas en document.xml del documento [${structure.index}]`
    );

    return document;
  }

  /**
   * Recorre recursivamente el árbol XML y actualiza referencias
   */
  private walkAndUpdate(node: any, structure: DocxStructure): void {
    if (!node || typeof node !== "object") {
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(item => this.walkAndUpdate(item, structure));
      return;
    }

    // Procesar cada clave del objeto
    for (const [key, value] of Object.entries(node)) {
      // Actualizar referencias a estilos (w:pStyle, w:rStyle, w:tblStyle)
      if (key === "w:pStyle" || key === "w:rStyle" || key === "w:tblStyle") {
        this.updateStyleReference(value, structure);
      }

      // Actualizar referencias a numeraciones (w:numId)
      if (key === "w:numId") {
        this.updateNumberingReference(value, structure);
      }

      // Actualizar referencias a relaciones (blip, imagedata, etc)
      if (key === "r:embed" || key === "r:id" || key === "r:link") {
        this.updateRelationshipReference(node, key, structure);
      }

      // Recursión
      this.walkAndUpdate(value, structure);
    }
  }

  /**
   * Actualiza referencia a estilo
   */
  private updateStyleReference(node: any, structure: DocxStructure): void {
    if (node && node.$?.["w:val"]) {
      const originalStyleId = node.$["w:val"];
      const newStyleId = structure.idMap.styles.get(originalStyleId);

      if (newStyleId && newStyleId !== originalStyleId && node.$) {
        node.$["w:val"] = newStyleId;
        this.log.debug(
          { docIndex: structure.index, original: originalStyleId, new: newStyleId },
          `Referencia a estilo actualizada: ${originalStyleId} -> ${newStyleId}`
        );
      }
    }
  }

  /**
   * Actualiza referencia a numeración
   */
  private updateNumberingReference(node: any, structure: DocxStructure): void {
    if (node && node.$?.["w:val"]) {
      const originalNumId = node.$["w:val"];
      const newNumId = structure.idMap.numberings.get(originalNumId);

      if (newNumId && newNumId !== originalNumId && node.$) {
        node.$["w:val"] = newNumId;
        this.log.debug(
          { docIndex: structure.index, original: originalNumId, new: newNumId },
          `Referencia a numeración actualizada: ${originalNumId} -> ${newNumId}`
        );
      }
    }
  }

  /**
   * Actualiza referencia a relación (rId)
   */
  private updateRelationshipReference(parent: any, attrKey: string, structure: DocxStructure): void {
    const originalRid = parent[attrKey];

    if (originalRid) {
      const newRid = structure.idMap.relationships.get(originalRid);

      if (newRid && newRid !== originalRid) {
        parent[attrKey] = newRid;
        this.log.debug(
          { docIndex: structure.index, original: originalRid, new: newRid },
          `Referencia a relación actualizada: ${originalRid} -> ${newRid}`
        );
      }
    }
  }

  /**
   * Extrae el contenido del body de un document.xml
   */
  extractBodyContent(document: any): any[] {
    // xml2js devuelve un objeto con la estructura parseada  
    const docElement = document["w:document"] || document;
    if (!docElement) {
      this.log.warn("No se encontró w:document");
      return [];
    }

    // En xml2js, los hijos están directamente como propiedades del objeto
    const body = docElement["w:body"];
    if (!body) {
      this.log.warn("No se encontró w:body");
      return [];
    }

    // El body debería ser un array con un elemento que contiene los hijos
    let bodyArray = Array.isArray(body) ? body : [body];
    let bodyContent = bodyArray[0]; // Tomamos el primer (y único) elemento

    // Recolectar todos los elementos hijos del body
    const bodyChildren: any[] = [];
    
    for (const [key, value] of Object.entries(bodyContent)) {
      // Saltar atributos ($) y texto (_)
      if (key === '$' || key === '_') {
        continue;
      }
      
      // Los elementos en xml2js están como arrays
      if (Array.isArray(value)) {
        for (const item of value) {
          bodyChildren.push({ [key]: item });
        }
      } else {
        bodyChildren.push({ [key]: value });
      }
    }

    // Filtrar w:sectPr final (se agregará uno nuevo al final del documento fusionado)
    return bodyChildren.filter((node, index) => {
      const isLastElement = index === bodyChildren.length - 1;
      const isSectPr = Object.keys(node)[0] === "w:sectPr";
      return !(isLastElement && isSectPr);
    });
  }
}
