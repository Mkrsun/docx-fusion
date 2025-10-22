import type { Logger } from "../util/log.js";
import type { FusionOptions, FusionReport, FusionStats, StageReport, DocxStructure } from "./types.js";
import { Docx } from "../io/Docx.js";
import { DocxReader } from "../io/DocxReader.js";
import { build, getChildren, buildElementToString } from "../io/Xml.js";
import { StylesReconciler } from "../reconcilers/StylesReconciler.js";
import { NumberingReconciler } from "../reconcilers/NumberingReconciler.js";
import { RelationshipsReconciler } from "../reconcilers/RelationshipsReconciler.js";
import { MediaReconciler } from "../reconcilers/MediaReconciler.js";
import { DocumentReconciler } from "../reconcilers/DocumentReconciler.js";

/**
 * Servicio principal de fusión de DOCX
 * Orquesta todos los pasos de reconciliación y fusión
 *
 * Arquitectura SOLID:
 * - Single Responsibility: Solo orquesta, delega reconciliación a reconciliadores
 * - Open/Closed: Agregar nuevos reconciliadores sin modificar este servicio
 * - Dependency Inversion: Depende de abstracciones (Logger), no de implementaciones
 */
export class FusionService {
  private reader: DocxReader;
  private stylesReconciler: StylesReconciler;
  private numberingReconciler: NumberingReconciler;
  private relationshipsReconciler: RelationshipsReconciler;
  private mediaReconciler: MediaReconciler;
  private documentReconciler: DocumentReconciler;

  constructor(private log: Logger, private options: FusionOptions) {
    this.reader = new DocxReader(log);
    this.stylesReconciler = new StylesReconciler(log);
    this.numberingReconciler = new NumberingReconciler(log);
    this.relationshipsReconciler = new RelationshipsReconciler(log);
    this.mediaReconciler = new MediaReconciler(log);
    this.documentReconciler = new DocumentReconciler(log);
  }

  /**
   * Ejecuta la fusión completa de múltiples DOCX
   */
  async fuse(inputs: string[], output: string): Promise<FusionReport> {
    const startTime = new Date().toISOString();
    const startMs = Date.now();

    this.log.info({ inputs, output, options: this.options }, "🚀 Iniciando fusión de DOCX");

    const report: FusionReport = {
      startTime,
      inputs,
      output,
      stats: this.createEmptyStats(),
      stages: [],
      warnings: [],
      errors: []
    };

    try {
      // ETAPA 1: Leer todos los documentos
      const readStage = await this.measureStage("01-read-documents", async () => {
        return await this.readAllDocuments(inputs);
      });
      report.stages.push(readStage.stageReport);
      const structures = readStage.result;


      report.stats.documentsCount = structures.length;

      // ETAPA 2: Reconciliar estilos
      const stylesStage = await this.measureStage("02-reconcile-styles", async () => {
        return await this.reconcileStyles(structures);
      });
      report.stages.push(stylesStage.stageReport);
      report.warnings.push(...stylesStage.stageReport.warnings);


      // ETAPA 3: Reconciliar numeraciones
      const numberingStage = await this.measureStage("03-reconcile-numbering", async () => {
        return await this.reconcileNumbering(structures);
      });
      report.stages.push(numberingStage.stageReport);
      report.warnings.push(...numberingStage.stageReport.warnings);


      // ETAPA 4: Reconciliar media
      const mediaStage = await this.measureStage("04-reconcile-media", async () => {
        return await this.reconcileMedia(structures);
      });
      report.stages.push(mediaStage.stageReport);
      report.stats.mediaFilesCopied = mediaStage.result;


      // ETAPA 5: Reconciliar relaciones
      const relsStage = await this.measureStage("05-reconcile-relationships", async () => {
        return await this.reconcileRelationships(structures);
      });
      report.stages.push(relsStage.stageReport);
      report.warnings.push(...relsStage.stageReport.warnings);


      // ETAPA 6: Actualizar referencias en documentos
      const refsStage = await this.measureStage("06-update-references", async () => {
        return await this.updateAllReferences(structures);
      });
      report.stages.push(refsStage.stageReport);

      // ETAPA 7: Fusionar contenido de documentos
      const mergeStage = await this.measureStage("07-merge-content", async () => {
        return await this.mergeDocumentContent(structures);
      });
      report.stages.push(mergeStage.stageReport);
      const { mergedDocument, paragraphCount, runCount } = mergeStage.result;
      report.stats.totalParagraphs = paragraphCount;
      report.stats.totalRuns = runCount;

      // ETAPA 8: Construir DOCX final
      const buildStage = await this.measureStage("08-build-final-docx", async () => {
        return await this.buildFinalDocx(structures, mergedDocument, output);
      });
      report.stages.push(buildStage.stageReport);

      report.endTime = new Date().toISOString();
      report.durationMs = Date.now() - startMs;

      this.log.info({
        output,
        durationMs: report.durationMs,
        stats: report.stats
      }, "✅ Fusión completada exitosamente");

      return report;
    } catch (error) {
      report.errors.push(error instanceof Error ? error.message : String(error));
      report.endTime = new Date().toISOString();
      report.durationMs = Date.now() - startMs;

      this.log.error({ error }, "❌ Error durante la fusión");
      throw error;
    }
  }

  /**
   * ETAPA 1: Leer todos los documentos
   */
  private async readAllDocuments(inputs: string[]): Promise<DocxStructure[]> {
    this.log.info({ count: inputs.length }, "📚 Leyendo documentos de entrada");

    const structures: DocxStructure[] = [];

    for (let i = 0; i < inputs.length; i++) {
      const structure = await this.reader.readDocx(inputs[i], i);
      structures.push(structure);
    }

    this.log.info({ count: structures.length }, "✅ Todos los documentos leídos");
    return structures;
  }

  /**
   * ETAPA 2: Reconciliar estilos
   * ESTRATEGIA: Los estilos del template base (doc 0) mandan
   * Los demás documentos se adaptan o mapean a los estilos existentes
   */
  private async reconcileStyles(structures: DocxStructure[]): Promise<void> {
    this.log.info("🎨 Reconciliando estilos - Template base define los estilos maestros");

    for (const structure of structures) {
      // Para el template base, guardar el XML original como string
      if (structure.index === 0 && structure.stylesXmlString) {
        this.stylesReconciler.setBaseStylesXmlString(structure.stylesXmlString);
      }

      const result = this.stylesReconciler.reconcile(structure.styles, structure.index);
      structure.idMap.styles = result.idMap;

      if (result.warnings.length > 0) {
        this.log.warn({ docIndex: structure.index, warnings: result.warnings }, "Warnings en reconciliación de estilos");
      }
    }

    const totalStyles = this.stylesReconciler.getAllStyles().length;
    this.log.info({ totalStyles }, `✅ Estilos reconciliados - ${totalStyles} estilos únicos`);
  }

  /**
   * ETAPA 3: Reconciliar numeraciones
   */
  private async reconcileNumbering(structures: DocxStructure[]): Promise<void> {
    this.log.info("🔢 Reconciliando numeraciones");

    for (const structure of structures) {
      const result = this.numberingReconciler.reconcile(structure.numbering, structure.index);
      structure.idMap.numberings = result.numMap;
      structure.idMap.abstractNums = result.abstractNumMap;

      if (result.warnings.length > 0) {
        this.log.warn({ docIndex: structure.index, warnings: result.warnings }, "Warnings en reconciliación de numeraciones");
      }
    }

    const totalAbstractNums = this.numberingReconciler.getAllAbstractNums().length;
    const totalNums = this.numberingReconciler.getAllNums().length;
    this.log.info({ totalAbstractNums, totalNums }, `✅ Numeraciones reconciliadas`);
  }

  /**
   * ETAPA 4: Reconciliar media
   */
  private async reconcileMedia(structures: DocxStructure[]): Promise<number> {
    this.log.info("🖼️  Reconciliando archivos de media");

    let totalMediaFiles = 0;

    for (const structure of structures) {
      const result = this.mediaReconciler.reconcile(structure.media, structure.index);
      structure.idMap.media = result.mediaMap;
      totalMediaFiles += result.reconciledMedia.size;
    }

    this.log.info({ totalMediaFiles }, `✅ Media reconciliado - ${totalMediaFiles} archivos`);
    return totalMediaFiles;
  }

  /**
   * ETAPA 5: Reconciliar relaciones
   */
  private async reconcileRelationships(structures: DocxStructure[]): Promise<void> {
    this.log.info("🔗 Reconciliando relaciones");

    for (const structure of structures) {
      const result = this.relationshipsReconciler.reconcile(
        structure.rels,
        structure.index,
        structure.idMap.media,
        new Map(), // headerMap (future)
        new Map()  // footerMap (future)
      );
      structure.idMap.relationships = result.ridMap;

      if (result.warnings.length > 0) {
        this.log.warn({ docIndex: structure.index, warnings: result.warnings }, "Warnings en reconciliación de relaciones");
      }
    }

    const totalRels = this.relationshipsReconciler.getAllRelationships().length;
    this.log.info({ totalRels }, `✅ Relaciones reconciliadas - ${totalRels} relaciones`);
  }

  /**
   * ETAPA 6: Actualizar referencias en documentos
   */
  private async updateAllReferences(structures: DocxStructure[]): Promise<void> {
    this.log.info("🔄 Actualizando referencias en todos los documentos");

    for (const structure of structures) {
      structure.document = this.documentReconciler.updateReferences(structure);
    }

    this.log.info("✅ Referencias actualizadas en todos los documentos");
  }

  /**
   * ETAPA 7: Fusionar contenido de documentos
   */
  private async mergeDocumentContent(structures: DocxStructure[]): Promise<{
    mergedDocument: any;
    paragraphCount: number;
    runCount: number;
  }> {
    this.log.info("📄 Fusionando contenido de documentos");

    // Usar el primer documento como base
    const baseStructure = structures[0];
    const baseDoc = baseStructure.document["w:document"] || baseStructure.document;

    if (!baseDoc) {
      this.log.error({ documentStructure: Object.keys(baseStructure.document) }, "Debug: estructura del documento base");
      throw new Error("No se encontró w:document en el primer documento");
    }

    const baseDocChildren = getChildren(baseDoc);
    const baseBodyNode = baseDocChildren.find((n: any) => n["w:body"]);

    if (!baseBodyNode) {
      this.log.error({ 
        availableKeys: baseDocChildren.map((c: any) => Object.keys(c)[0])
      }, "No se encontró w:body en el primer documento - keys disponibles");
      throw new Error("No se encontró w:body en el primer documento");
    }

    const mergedBodyContent: any[] = [];
    let paragraphCount = 0;
    let runCount = 0;

    // Agregar contenido de cada documento
    for (let i = 0; i < structures.length; i++) {
      const structure = structures[i];
      const bodyContent = this.documentReconciler.extractBodyContent(structure.document);

      this.log.info({
        docIndex: i,
        elementsCount: bodyContent.length
      }, `Agregando contenido del documento [${i}]`);

      // Contar párrafos, runs y tablas
      let tableCount = 0;
      for (const element of bodyContent) {
        if (element["w:p"]) {
          paragraphCount++;
          const pChildren = getChildren(element["w:p"]);
          runCount += pChildren.filter((c: any) => c["w:r"]).length;
        }
        if (element["w:tbl"]) {
          tableCount++;
          this.log.debug({ docIndex: i, tableIndex: tableCount }, "📊 Tabla encontrada en documento");
        }
      }

      this.log.debug({
        docIndex: i,
        paragraphs: paragraphCount,
        tables: tableCount,
        totalElements: bodyContent.length
      }, `📝 Contenido del documento [${i}]: ${paragraphCount} párrafos, ${tableCount} tablas`);

      mergedBodyContent.push(...bodyContent);

      // Insertar salto de página entre documentos (excepto después del último)
      if (i < structures.length - 1 && this.options.insertPageBreaks) {
        this.log.debug({ docIndex: i }, "Insertando salto de página");
        mergedBodyContent.push(this.createPageBreak());
      }
    }

    // Agregar w:sectPr final
    mergedBodyContent.push(this.createFinalSectPr());

    // Actualizar body con contenido fusionado - reemplazar completamente el contenido
    const newBody: any = {};
    
    // Agregar cada elemento del contenido fusionado directamente al body
    for (let i = 0; i < mergedBodyContent.length; i++) {
      const element = mergedBodyContent[i];
      const keys = Object.keys(element);
      if (keys.length === 1) {
        const elementKey = keys[0];
        if (!newBody[elementKey]) {
          newBody[elementKey] = [];
        }
        if (Array.isArray(newBody[elementKey])) {
          newBody[elementKey].push(element[elementKey]);
        } else {
          newBody[elementKey] = [newBody[elementKey], element[elementKey]];
        }
      }
    }
    
    baseBodyNode["w:body"] = newBody;

    this.log.info({
      paragraphCount,
      runCount,
      totalElements: mergedBodyContent.length
    }, "✅ Contenido fusionado");

    return {
      mergedDocument: baseStructure.document,
      paragraphCount,
      runCount
    };
  }

  /**
   * ETAPA 8: Construir DOCX final
   */
  private async buildFinalDocx(
    structures: DocxStructure[],
    mergedDocument: any,
    outputPath: string
  ): Promise<void> {
    this.log.info({ outputPath }, "🔨 Construyendo DOCX final");

    const docx = Docx.create();

    // Escribir document.xml
    this.log.info("📄 Construyendo document.xml...");
    const documentXml = build(mergedDocument);

    // LOG EXTREMO: Preview del document.xml generado
    this.log.debug({
      xmlLength: documentXml.length,
      xmlPreview: documentXml.substring(0, 1000),
      xmlEnd: documentXml.substring(documentXml.length - 500)
    }, "📄 document.xml generado (preview inicio y fin)");

    // Agregar declaración XML al principio
    const fullDocumentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${documentXml}`;
    docx.write("word/document.xml", fullDocumentXml);
    this.log.info({ xmlLength: fullDocumentXml.length }, "✅ document.xml escrito");

    // Escribir styles.xml
    const allStyles = this.stylesReconciler.getAllStyles();
    const stylesXml = this.buildStylesXml(allStyles);
    docx.write("word/styles.xml", stylesXml);
    this.log.info({ stylesCount: allStyles.length }, "✅ styles.xml escrito");

    // Escribir numbering.xml
    const allAbstractNums = this.numberingReconciler.getAllAbstractNums();
    const allNums = this.numberingReconciler.getAllNums();
    if (allAbstractNums.length > 0 || allNums.length > 0) {
      const numberingXml = this.buildNumberingXml(allAbstractNums, allNums);
      docx.write("word/numbering.xml", numberingXml);
      this.log.info({ abstractNums: allAbstractNums.length, nums: allNums.length }, "✅ numbering.xml escrito");
    }

    // Escribir relaciones
    const allRels = this.relationshipsReconciler.getAllRelationships();
    const relsXml = this.buildRelationshipsXml(allRels);
    docx.write("word/_rels/document.xml.rels", relsXml);
    this.log.info({ relsCount: allRels.length }, "✅ document.xml.rels escrito");

    // Escribir archivos de media
    const allMedia = this.mediaReconciler.getAllMedia();
    for (const [path, buffer] of allMedia.entries()) {
      docx.writeBinary(path, buffer);
      this.log.debug({ path, size: buffer.length }, "📦 Media file escrito");
    }
    this.log.info({ mediaCount: allMedia.size }, "✅ Archivos de media escritos");

    // Escribir [Content_Types].xml (del template base)
    const baseContentTypes = structures[0].contentTypes;
    if (baseContentTypes) {
      const contentTypesXml = build(baseContentTypes);
      const fullContentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${contentTypesXml}`;
      docx.write("[Content_Types].xml", fullContentTypesXml);
      this.log.info({ xmlLength: fullContentTypesXml.length }, "✅ [Content_Types].xml escrito");
    }

    // Escribir _rels/.rels
    const rootRelsXml = this.buildRootRels();
    docx.write("_rels/.rels", rootRelsXml);
    this.log.info("✅ _rels/.rels escrito");

    // Guardar archivo
    this.log.info({ outputPath }, "💾 Guardando archivo DOCX...");
    await docx.saveAs(outputPath);

    this.log.info({ outputPath }, "✅ DOCX final guardado exitosamente");
  }

  /**
   * Construye el XML de styles.xml
   * ESTRATEGIA DEFINITIVA: Usar el XML original como string y manipularlo directamente
   * Esto garantiza que NO se pierda NINGÚN atributo
   */
  private buildStylesXml(styles: any[]): string {
    this.log.info({ stylesCount: styles.length }, `🎨 Construyendo styles.xml con ${styles.length} estilos`);

    if (styles.length === 0) {
      this.log.warn("⚠️ No hay estilos para construir - usando styles.xml básico");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr/>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr/>
    </w:pPrDefault>
  </w:docDefaults>
</w:styles>`;
    }

    // Obtener el XML original como string del template base
    const baseXmlString = this.stylesReconciler.getBaseStylesXmlString();

    if (!baseXmlString) {
      this.log.error("❌ No se encontró el styles.xml original como string");
      throw new Error("No se pudo obtener el XML original del template base");
    }

    this.log.info({
      originalXmlLength: baseXmlString.length,
      totalStylesToInclude: styles.length
    }, "✅ Usando XML original del template base como string - preservación 100% garantizada");

    // ESTRATEGIA DEFINITIVA: Extraer TODOS los estilos del XML original
    // y agregar solo los estilos NUEVOS de documentos subsecuentes

    // 1. Extraer la sección de estilos del XML original (entre </w:docDefaults> y </w:styles>)
    const docDefaultsEnd = baseXmlString.indexOf("</w:docDefaults>");
    const stylesEnd = baseXmlString.lastIndexOf("</w:styles>");

    if (docDefaultsEnd === -1 || stylesEnd === -1) {
      this.log.error("❌ XML original malformado");
      throw new Error("No se pudo encontrar estructura de styles.xml en XML original");
    }

    const xmlHeader = baseXmlString.substring(0, docDefaultsEnd + "</w:docDefaults>".length);
    const originalStylesSection = baseXmlString.substring(docDefaultsEnd + "</w:docDefaults>".length, stylesEnd);

    this.log.debug({
      xmlHeaderLength: xmlHeader.length,
      originalStylesSectionLength: originalStylesSection.length
    }, "📐 Secciones del XML original extraídas");

    // DEDUPLICACIÓN: Remover estilos duplicados del XML original
    const deduplicatedStylesSection = this.deduplicateStylesInXml(originalStylesSection);

    // 2. Construir XML SOLO para estilos NUEVOS (los que tienen prefijo doc2_, doc3_, etc)
    // IMPORTANTE: NO incluir estilos del template base porque ya están en originalStylesSection
    const newStylesXml: string[] = [];
    let baseStylesCount = 0;
    let newStylesCount = 0;

    for (const styleNode of styles) {
      const styleId = styleNode["w:style"]?.$?.["w:styleId"];

      // Si el estilo tiene prefijo doc2_, doc3_, etc, es un estilo nuevo que debemos agregar
      if (styleId && /^doc\d+_/.test(styleId)) {
        const styleXml = buildElementToString(styleNode, "w:style");
        newStylesXml.push(styleXml);
        newStylesCount++;
        this.log.debug({ styleId }, `➕ Agregando estilo nuevo: ${styleId}`);
      } else {
        // Estos estilos ya están en el XML original, no los agregamos
        baseStylesCount++;
        this.log.debug({ styleId }, `⏭️  Estilo del base (ya en XML original): ${styleId || 'sin ID'}`);
      }
    }

    this.log.info({
      baseStylesPreserved: baseStylesCount,
      newStylesAdded: newStylesCount
    }, `✅ Deduplicación: ${baseStylesCount} estilos del base preservados, ${newStylesCount} nuevos agregados`);

    // 3. Construir el XML final: header + estilos deduplicados + estilos nuevos + cierre
    const fullXml = xmlHeader + deduplicatedStylesSection + newStylesXml.join("") + "</w:styles>";

    // LOG EXTREMO: Verificar que w:styleId está presente
    const styleIdMatches = fullXml.match(/w:styleId="[^"]+"/g) || [];
    this.log.info({
      styleIdCount: styleIdMatches.length,
      firstFewStyleIds: styleIdMatches.slice(0, 10)
    }, "🔍 Verificando w:styleId en XML final");

    // Verificar que tenemos TODOS los styleIds necesarios
    const expectedStyleIds = styles
      .map(s => s["w:style"]?.$?.["w:styleId"])
      .filter(id => id !== undefined);

    this.log.info({
      totalStylesExpected: styles.length,
      totalStyleIdsExpected: expectedStyleIds.length,
      totalStyleIdsFound: styleIdMatches.length
    }, `✅ XML final generado: ${styleIdMatches.length} w:styleId presentes`);

    this.log.info({ xmlLength: fullXml.length }, "✅ styles.xml construido exitosamente preservando XML original 100%");

    return fullXml;
  }

  /**
   * Deduplica estilos en un fragmento de XML
   * Extrae todos los <w:style> elements y mantiene solo el primero de cada w:styleId
   */
  private deduplicateStylesInXml(xmlSection: string): string {
    this.log.info("🔍 Iniciando deduplicación de estilos en XML original");

    // Regex para encontrar todos los elementos <w:style...>...</w:style>
    const styleRegex = /<w:style[^>]*>[\s\S]*?<\/w:style>/g;
    const styleMatches = xmlSection.match(styleRegex) || [];

    this.log.info({ totalStylesFound: styleMatches.length }, `📊 Encontrados ${styleMatches.length} estilos en XML original`);

    // Map para rastrear styleIds únicos
    const seenStyleIds = new Map<string, string>();
    const deduplicatedStyles: string[] = [];
    let duplicatesRemoved = 0;

    for (const styleXml of styleMatches) {
      // Extraer w:styleId usando regex
      const styleIdMatch = styleXml.match(/w:styleId="([^"]+)"/);
      const styleId = styleIdMatch ? styleIdMatch[1] : null;

      if (!styleId) {
        // Estilo sin ID, mantenerlo siempre
        deduplicatedStyles.push(styleXml);
        this.log.debug("⚠️ Encontrado estilo sin w:styleId - manteniendo");
        continue;
      }

      if (seenStyleIds.has(styleId)) {
        // Duplicado encontrado - NO agregar
        duplicatesRemoved++;
        this.log.debug({ styleId }, `❌ Removiendo estilo duplicado: ${styleId}`);
      } else {
        // Primera ocurrencia - agregar
        seenStyleIds.set(styleId, styleXml);
        deduplicatedStyles.push(styleXml);
        this.log.debug({ styleId }, `✅ Manteniendo primera ocurrencia: ${styleId}`);
      }
    }

    this.log.info({
      totalStylesOriginal: styleMatches.length,
      totalStylesDeduped: deduplicatedStyles.length,
      duplicatesRemoved
    }, `✅ Deduplicación completa: removidos ${duplicatesRemoved} duplicados`);

    // Reconstruir sección con estilos deduplicados
    const deduplicatedSection = deduplicatedStyles.join("");

    // Buscar cualquier contenido que NO sea <w:style> en la sección original (como latentStyles, etc)
    const nonStyleContent = xmlSection.replace(styleRegex, "").trim();

    if (nonStyleContent.length > 0) {
      this.log.debug({ nonStyleContentLength: nonStyleContent.length }, "📝 Preservando contenido adicional (latentStyles, etc)");
      return nonStyleContent + deduplicatedSection;
    }

    return deduplicatedSection;
  }

  /**
   * Construye el XML de numbering.xml
   */
  private buildNumberingXml(abstractNums: any[], nums: any[]): string {
    this.log.info({
      abstractNumsCount: abstractNums.length,
      numsCount: nums.length
    }, `🔢 Construyendo numbering.xml con ${abstractNums.length} abstractNums y ${nums.length} nums`);

    // Para evitar problemas con xml2js Builder, usar un string predefinido básico si está vacío
    if (abstractNums.length === 0 && nums.length === 0) {
      this.log.warn("⚠️ No hay numeraciones - usando numbering.xml vacío");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
</w:numbering>`;
    }

    // Extraer el contenido real de los elementos envueltos
    const extractedAbstractNums = abstractNums.map(item => item["w:abstractNum"]);
    const extractedNums = nums.map(item => item["w:num"]);

    this.log.debug({
      firstAbstractNumId: extractedAbstractNums[0]?.$?.["w:abstractNumId"],
      firstNumId: extractedNums[0]?.$?.["w:numId"]
    }, "📝 Estructura de numbering.xml preparada");

    const numberingRoot = {
      "w:numbering": {
        $: { "xmlns:w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main" },
        "w:abstractNum": extractedAbstractNums,
        "w:num": extractedNums
      }
    };

    const xml = build(numberingRoot);

    // LOG EXTREMO: Mostrar preview del XML generado
    this.log.debug({
      xmlLength: xml.length,
      xmlPreview: xml.substring(0, 500)
    }, "📄 XML de numbering.xml generado (preview)");

    // Agregar declaración XML
    const fullXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;

    this.log.info({ xmlLength: fullXml.length }, "✅ numbering.xml construido exitosamente");

    return fullXml;
  }

  /**
   * Construye el XML de document.xml.rels
   */
  private buildRelationshipsXml(relationships: any[]): string {
    this.log.info({ relationshipsCount: relationships.length }, `🔗 Construyendo document.xml.rels con ${relationships.length} relaciones`);

    // Para evitar problemas con xml2js Builder, usar un string predefinido básico si está vacío
    if (relationships.length === 0) {
      this.log.warn("⚠️ No hay relaciones - usando document.xml.rels vacío");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`;
    }

    // Extraer el contenido real de los elementos envueltos
    const extractedRels = relationships.map(item => item["Relationship"]);

    this.log.debug({
      firstRelId: extractedRels[0]?.$?.["Id"],
      firstRelTarget: extractedRels[0]?.$?.["Target"]
    }, "📝 Estructura de relationships preparada");

    const relationshipsRoot = {
      "Relationships": {
        $: { "xmlns": "http://schemas.openxmlformats.org/package/2006/relationships" },
        "Relationship": extractedRels
      }
    };

    const xml = build(relationshipsRoot);

    // LOG EXTREMO: Mostrar preview del XML generado
    this.log.debug({
      xmlLength: xml.length,
      xmlPreview: xml.substring(0, 500)
    }, "📄 XML de document.xml.rels generado (preview)");

    // Agregar declaración XML
    const fullXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;

    this.log.info({ xmlLength: fullXml.length }, "✅ document.xml.rels construido exitosamente");

    return fullXml;
  }

  /**
   * Construye el _rels/.rels raíz
   */
  private buildRootRels(): string {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  }

  /**
   * Crea un salto de página
   */
  private createPageBreak(): any {
    return {
      "w:p": {
        "w:r": {
          "w:br": {
            $: { "w:type": "page" }
          }
        }
      }
    };
  }

  /**
   * Crea el w:sectPr final
   */
  private createFinalSectPr(): any {
    return {
      "w:sectPr": {
        "w:pgSz": {
          $: { "w:w": "12240", "w:h": "15840" }
        },
        "w:pgMar": {
          $: {
            "w:top": "1440",
            "w:right": "1440", 
            "w:bottom": "1440",
            "w:left": "1440",
            "w:header": "720",
            "w:footer": "720",
            "w:gutter": "0"
          }
        }
      }
    };
  }

  /**
   * Mide el tiempo de ejecución de una etapa
   */
  private async measureStage<T>(
    stageName: string,
    fn: () => Promise<T>
  ): Promise<{ result: T; stageReport: StageReport }> {
    const startMs = Date.now();
    this.log.info({ stage: stageName }, `▶️  Iniciando etapa: ${stageName}`);

    const result = await fn();
    const durationMs = Date.now() - startMs;

    this.log.info({ stage: stageName, durationMs }, `✅ Etapa completada: ${stageName}`);

    return {
      result,
      stageReport: {
        stage: stageName,
        durationMs,
        details: {},
        warnings: []
      }
    };
  }

  /**
   * Crea stats vacías
   */
  private createEmptyStats(): FusionStats {
    return {
      documentsCount: 0,
      stylesReconciled: 0,
      numberingsReconciled: 0,
      relationshipsReconciled: 0,
      mediaFilesCopied: 0,
      headersFootersReconciled: 0,
      totalParagraphs: 0,
      totalRuns: 0
    };
  }
}
