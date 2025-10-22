import type { Logger } from "../util/log.js";
import type { ReconciliationResult } from "../core/types.js";
import { getChildren } from "../io/Xml.js";

/**
 * Reconciliador de estilos (styles.xml)
 * Evita duplicados y reasigna IDs para prevenir conflictos
 *
 * Estrategia:
 * - El primer documento mantiene sus styleIds originales
 * - Documentos subsecuentes reciben prefijos: doc2_Normal, doc3_Heading1, etc
 * - Se deduplican estilos idénticos por contenido
 * - PRESERVA el objeto parseado completo para evitar pérdida de atributos
 */
export class StylesReconciler {
  private seenStyles = new Map<string, any>(); // styleId -> estilo completo (objeto parseado)
  private baseStylesXml: any | null = null; // Guardar el styles.xml completo del template base
  private baseDocDefaults: any | null = null; // Guardar docDefaults del template base
  private baseStylesXmlString: string | null = null; // XML original como string

  constructor(private log: Logger) {}

  /**
   * Guarda el XML original como string del template base
   * Esto preserva el formato exacto sin pérdida de atributos
   */
  setBaseStylesXmlString(xmlString: string): void {
    this.baseStylesXmlString = xmlString;
    this.log.info({ xmlLength: xmlString.length }, "💾 Guardado styles.xml original como string");
  }

  /**
   * Reconcilia estilos de un documento
   * @param styles - El nodo w:styles parseado COMPLETO (con todos sus atributos y namespaces)
   * @param docIndex - Índice del documento (0-based)
   * @returns Resultado con idMap y estilos reconciliados
   */
  reconcile(styles: any, docIndex: number): ReconciliationResult {
    this.log.info({ docIndex }, `🎨 Reconciliando estilos del documento [${docIndex}]`);

    const idMap = new Map<string, string>();
    const warnings: string[] = [];

    if (!styles) {
      this.log.debug({ docIndex }, "No hay estilos que reconciliar");
      return { idMap, reconciled: [], warnings };
    }

    // xml2js devuelve un objeto con la estructura parseada
    const stylesElement = styles["w:styles"] || styles;
    if (!stylesElement) {
      this.log.warn({ docIndex }, "No se encontró w:styles en el documento");
      return { idMap, reconciled: [], warnings };
    }

    // LOG EXTREMO: Mostrar estructura completa del elemento styles
    this.log.debug({
      docIndex,
      hasAttributes: !!stylesElement.$,
      attributeKeys: stylesElement.$ ? Object.keys(stylesElement.$) : [],
      attributesCount: stylesElement.$ ? Object.keys(stylesElement.$).length : 0
    }, "📋 Atributos del elemento w:styles");

    // Para el documento base, guardar el styles.xml COMPLETO (con namespaces y docDefaults)
    if (docIndex === 0) {
      this.baseStylesXml = styles;
      this.log.info({ docIndex }, "💾 Guardando styles.xml completo del template base para preservar namespaces");
    }

    const children = getChildren(stylesElement);

    // Separar docDefaults de styles
    const docDefaults = children.filter((n: any) => n["w:docDefaults"]);
    const styleNodes = children.filter((n: any) => n["w:style"]);
    const others = children.filter((n: any) => !n["w:docDefaults"] && !n["w:style"]);

    // Para el documento base, guardar docDefaults completos
    if (docIndex === 0 && docDefaults.length > 0) {
      this.baseDocDefaults = docDefaults[0];
      this.log.debug({
        docIndex,
        hasRPrDefault: !!docDefaults[0]["w:docDefaults"]?.["w:rPrDefault"],
        hasPPrDefault: !!docDefaults[0]["w:docDefaults"]?.["w:pPrDefault"]
      }, "💾 Guardando docDefaults del template base");
    }

    this.log.debug({
      docIndex,
      docDefaults: docDefaults.length,
      styles: styleNodes.length,
      others: others.length
    }, "Estructura de styles.xml");

    // Para el primer documento, registrar todos los estilos sin cambios
    if (docIndex === 0) {
      this.log.info({ docIndex }, "Primer documento - registrando estilos sin modificar IDs");

      for (const styleNode of styleNodes) {
        const style = styleNode["w:style"];
        const styleId = style.$?.["w:styleId"];

        if (styleId) {
          // Guardar el NODO COMPLETO (con todos los atributos)
          this.seenStyles.set(styleId, styleNode);
          idMap.set(styleId, styleId); // Mismo ID

          // LOG EXTREMO: Mostrar todos los atributos del estilo
          this.log.debug({
            styleId,
            attributes: style.$ ? Object.keys(style.$) : [],
            hasType: !!style.$?.["w:type"],
            type: style.$?.["w:type"],
            isDefault: style.$?.["w:default"]
          }, `Estilo registrado con TODOS sus atributos: ${styleId}`);
        }
      }

      return {
        idMap,
        reconciled: styleNodes,
        warnings
      };
    }

    // Para documentos subsecuentes, aplicar prefijo y deduplicar
    const prefix = `doc${docIndex + 1}_`;
    this.log.info({ docIndex, prefix }, `Aplicando prefijo a estilos: ${prefix}`);

    const reconciled: any[] = [];

    for (const styleNode of styleNodes) {
      const style = styleNode["w:style"];
      const originalId = style.$?.["w:styleId"];

      if (!originalId) {
        this.log.warn({ docIndex }, "Estilo sin styleId encontrado, omitiendo");
        warnings.push(`Documento ${docIndex}: Estilo sin styleId`);
        continue;
      }

      // Verificar si ya existe un estilo con el mismo ID
      if (this.seenStyles.has(originalId)) {
        // Comparar contenido para ver si es idéntico
        const existingNode = this.seenStyles.get(originalId);
        const existingStyle = existingNode["w:style"];

        if (this.areStylesEqual(style, existingStyle)) {
          // Estilo duplicado idéntico - reusar el existente
          idMap.set(originalId, originalId);
          this.log.debug({ docIndex, styleId: originalId }, `Estilo duplicado idéntico - reusando: ${originalId}`);
          continue;
        } else {
          // Estilo con mismo ID pero contenido diferente - aplicar prefijo
          const newId = prefix + originalId;
          if (style.$) {
            style.$["w:styleId"] = newId;
          }

          // IMPORTANTE: También actualizar w:name para evitar nombres duplicados
          if (style["w:name"] && Array.isArray(style["w:name"]) && style["w:name"][0]?.$) {
            const originalName = style["w:name"][0].$.["w:val"];
            const newName = prefix + originalName;
            style["w:name"][0].$.["w:val"] = newName;
            this.log.debug({ originalName, newName }, `Nombre de estilo actualizado: ${originalName} -> ${newName}`);
          }

          idMap.set(originalId, newId);
          // Guardar el NODO COMPLETO
          this.seenStyles.set(newId, styleNode);
          reconciled.push(styleNode);

          // LOG EXTREMO
          this.log.debug({
            docIndex,
            originalId,
            newId,
            preservedAttributes: style.$ ? Object.keys(style.$) : []
          }, `Estilo renombrado preservando TODOS los atributos: ${originalId} -> ${newId}`);
        }
      } else {
        // Estilo nuevo - registrar con ID original
        this.seenStyles.set(originalId, styleNode);
        idMap.set(originalId, originalId);
        reconciled.push(styleNode);
        this.log.debug({ docIndex, styleId: originalId }, `Estilo nuevo registrado: ${originalId}`);
      }
    }

    this.log.info({
      docIndex,
      originalCount: styleNodes.length,
      reconciledCount: reconciled.length,
      duplicatesSkipped: styleNodes.length - reconciled.length
    }, `✅ Estilos reconciliados del documento [${docIndex}]`);

    return {
      idMap,
      reconciled,
      warnings
    };
  }

  /**
   * Compara dos estilos para determinar si son idénticos
   * (Comparación simplificada - en producción se podría hacer más exhaustiva)
   */
  private areStylesEqual(style1: any, style2: any): boolean {
    // Comparación básica por serialización JSON
    // Excluir styleId de la comparación
    const s1 = { ...style1 };
    const s2 = { ...style2 };
    if (s1.$) delete s1.$["w:styleId"];
    if (s2.$) delete s2.$["w:styleId"];

    return JSON.stringify(s1) === JSON.stringify(s2);
  }

  /**
   * Obtiene todos los estilos reconciliados hasta el momento
   * Retorna los NODOS COMPLETOS (no solo el contenido de w:style)
   */
  getAllStyles(): any[] {
    return Array.from(this.seenStyles.values());
  }

  /**
   * Obtiene el styles.xml completo del template base
   * Esto incluye TODOS los namespaces y docDefaults
   */
  getBaseStylesXml(): any | null {
    return this.baseStylesXml;
  }

  /**
   * Obtiene los docDefaults del template base
   */
  getBaseDocDefaults(): any | null {
    return this.baseDocDefaults;
  }

  /**
   * Obtiene el XML original del template base como string
   */
  getBaseStylesXmlString(): string | null {
    return this.baseStylesXmlString;
  }
}
