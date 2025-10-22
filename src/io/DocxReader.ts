import { Docx } from "./Docx.js";
import { parse } from "./Xml.js";
import type { DocxStructure, IdMap } from "../core/types.js";
import type { Logger } from "../util/log.js";

/**
 * Lee y parsea la estructura completa de un DOCX
 * Responsabilidad: I/O y parsing (Single Responsibility)
 */
export class DocxReader {
  constructor(private log: Logger) {}

  /**
   * Lee un DOCX y extrae toda su estructura parseada
   */
  async readDocx(filePath: string, index: number): Promise<DocxStructure> {
    const docx = await Docx.open(filePath);
    
    this.log.debug({ path: filePath }, "Parseando word/document.xml");

    // Leer document.xml
    const documentXml = await docx.read("word/document.xml");
    if (!documentXml) {
      throw new Error("No se encontró word/document.xml");
    }
    
    // LOG EXTENSIVO: Mostrar XML crudo
    this.log.debug({ path: filePath, xmlLength: documentXml.length }, "XML crudo de document.xml");
    this.log.debug({ path: filePath, xmlPreview: documentXml.substring(0, 500) }, "Primeros 500 caracteres del XML");
    
    const document = await parse(documentXml);
    
    // LOG EXTENSIVO: Mostrar estructura parseada
    this.log.debug({ path: filePath, parsedKeys: Object.keys(document) }, "Claves principales del documento parseado");
    if (document["w:document"]) {
      this.log.debug({ path: filePath, documentKeys: Object.keys(document["w:document"]) }, "Claves de w:document");
      if (document["w:document"]["w:body"]) {
        const body = document["w:document"]["w:body"];
        this.log.debug({ 
          path: filePath, 
          bodyKeys: Object.keys(body),
          bodyType: typeof body,
          isArray: Array.isArray(body)
        }, "Estructura de w:body");
        
        // LOG EXTENSIVO: Contar elementos específicos
        let tableCount = 0;
        let paragraphCount = 0;
        
        // xml2js parsea el body como un array de elementos mixtos
        // Necesitamos iterar a través de los elementos del body
        const bodyElements = body[0] || body; // Verificar si es un array envuelto
        
        if (bodyElements && typeof bodyElements === 'object') {
          // Contar párrafos
          if (bodyElements["w:p"]) {
            paragraphCount = Array.isArray(bodyElements["w:p"]) ? bodyElements["w:p"].length : 1;
          }
          
          // Contar tablas
          if (bodyElements["w:tbl"]) {
            tableCount = Array.isArray(bodyElements["w:tbl"]) ? bodyElements["w:tbl"].length : 1;
          }
          
          // LOG: Mostrar todas las claves disponibles en bodyElements
          this.log.debug({ 
            path: filePath, 
            bodyElementKeys: Object.keys(bodyElements),
            bodyElementsType: typeof bodyElements
          }, "Claves disponibles en bodyElements");
        }
        
        this.log.debug({ 
          path: filePath, 
          tableCount, 
          paragraphCount 
        }, "Conteo de elementos en w:body");
      }
    }

    // Leer y parsear styles.xml
    this.log.debug({ path: filePath }, "Parseando word/styles.xml");
    const stylesXml = await docx.read("word/styles.xml");
    const styles = stylesXml ? await parse(stylesXml) : null;

    // Guardar el XML original como string para preservarlo completamente
    const stylesXmlString = stylesXml || null;

    // Leer y parsear numbering.xml
    this.log.debug({ path: filePath }, "Parseando word/numbering.xml");
    const numberingXml = await docx.read("word/numbering.xml");
    const numbering = numberingXml ? await parse(numberingXml) : null;

    // Leer y parsear document.xml.rels
    this.log.debug({ path: filePath }, "Parseando word/_rels/document.xml.rels");
    const relsXml = await docx.read("word/_rels/document.xml.rels");
    const rels = relsXml ? await parse(relsXml) : null;

    // Leer headers
    this.log.debug({ path: filePath }, "Leyendo headers");
    const headers = new Map<string, any>();
    const headerFiles = docx.list("word/header");
    for (const hFile of headerFiles) {
      const xml = await docx.read(hFile);
      if (xml) {
        headers.set(hFile, await parse(xml));
        this.log.debug({ file: hFile }, "Header parseado");
      }
    }

    // Leer footers
    this.log.debug({ path: filePath }, "Leyendo footers");
    const footers = new Map<string, any>();
    const footerFiles = docx.list("word/footer");
    for (const fFile of footerFiles) {
      const xml = await docx.read(fFile);
      if (xml) {
        footers.set(fFile, await parse(xml));
        this.log.debug({ file: fFile }, "Footer parseado");
      }
    }

    // Leer media files
    this.log.debug({ path: filePath }, "Leyendo archivos de media");
    const media = new Map<string, Buffer>();
    const mediaFiles = docx.list("word/media/");
    for (const mFile of mediaFiles) {
      const buff = await docx.readBinary(mFile);
      if (buff) {
        media.set(mFile, buff);
        this.log.debug({ file: mFile, size: buff.length }, "Media leído");
      }
    }

    // Leer Content Types
    this.log.debug({ path: filePath }, "Parseando [Content_Types].xml");
    const contentTypesXml = await docx.read("[Content_Types].xml");
    const contentTypes = contentTypesXml ? await parse(contentTypesXml) : null;

    const structure: DocxStructure = {
      filename: filePath,
      index,
      document,
      styles,
      stylesXmlString,
      numbering,
      rels,
      headers,
      footers,
      media,
      contentTypes,
      idMap: this.createEmptyIdMap()
    };

    this.log.info({
      path: filePath,
      index,
      hasStyles: !!styles,
      hasNumbering: !!numbering,
      hasRels: !!rels,
      headersCount: headers.size,
      footersCount: footers.size,
      mediaCount: media.size
    }, `✅ DOCX [${index}] leído exitosamente`);

    return structure;
  }

  /**
   * Crea un IdMap vacío
   */
  private createEmptyIdMap(): IdMap {
    return {
      styles: new Map(),
      numberings: new Map(),
      abstractNums: new Map(),
      relationships: new Map(),
      media: new Map()
    };
  }
}
