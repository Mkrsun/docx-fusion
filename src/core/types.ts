/**
 * Tipos para el sistema de fusión de DOCX
 */

export type FusionOptions = {
  /** Logging detallado en cada etapa */
  verbose: boolean;
  /** Insertar saltos de sección entre documentos */
  insertSectionBreaks: boolean;
  /** Insertar salto de página entre documentos */
  insertPageBreaks: boolean;
};

export type FusionRun = {
  /** Archivos de entrada en orden de fusión */
  inputs: string[];
  /** Archivo de salida fusionado */
  output: string;
  /** Archivo de reporte JSON */
  report: string;
  /** Directorio para checkpoints por etapa (opcional) */
  checkpointsDir?: string;
  /** Opciones de fusión */
  options?: Partial<FusionOptions>;
};

export type FusionReport = {
  /** Timestamp de inicio */
  startTime: string;
  /** Timestamp de fin */
  endTime?: string;
  /** Duración en ms */
  durationMs?: number;
  /** Archivos fusionados */
  inputs: string[];
  /** Archivo resultante */
  output: string;
  /** Estadísticas de fusión */
  stats: FusionStats;
  /** Etapas ejecutadas */
  stages: StageReport[];
  /** Warnings durante la fusión */
  warnings: string[];
  /** Errores (si hubo) */
  errors: string[];
};

export type FusionStats = {
  /** Total de documentos fusionados */
  documentsCount: number;
  /** Estilos reconciliados */
  stylesReconciled: number;
  /** Numeraciones reconciliadas */
  numberingsReconciled: number;
  /** Relaciones reconciliadas */
  relationshipsReconciled: number;
  /** Media files copiados */
  mediaFilesCopied: number;
  /** Headers/Footers reconciliados */
  headersFootersReconciled: number;
  /** Párrafos totales */
  totalParagraphs: number;
  /** Runs totales */
  totalRuns: number;
};

export type StageReport = {
  /** Nombre de la etapa */
  stage: string;
  /** Duración en ms */
  durationMs: number;
  /** Detalles de la etapa */
  details: Record<string, any>;
  /** Warnings de esta etapa */
  warnings: string[];
};

/**
 * Estructura interna de un DOCX parseado
 */
export type DocxStructure = {
  /** Nombre del archivo original */
  filename: string;
  /** Índice en el orden de fusión */
  index: number;
  /** Contenido del document.xml parseado */
  document: any;
  /** Contenido del styles.xml parseado */
  styles: any | null;
  /** XML original de styles.xml como string (para preservar formato exacto) */
  stylesXmlString: string | null;
  /** Contenido del numbering.xml parseado */
  numbering: any | null;
  /** Contenido de document.xml.rels parseado */
  rels: any | null;
  /** Headers parseados */
  headers: Map<string, any>;
  /** Footers parseados */
  footers: Map<string, any>;
  /** Archivos de media */
  media: Map<string, Buffer>;
  /** Content Types */
  contentTypes: any | null;
  /** Mapeo de IDs originales a reconciliados */
  idMap: IdMap;
};

/**
 * Mapeo de IDs para reconciliación
 */
export type IdMap = {
  /** styleId original -> styleId reconciliado */
  styles: Map<string, string>;
  /** numId original -> numId reconciliado */
  numberings: Map<string, string>;
  /** abstractNumId original -> abstractNumId reconciliado */
  abstractNums: Map<string, string>;
  /** rId original -> rId reconciliado */
  relationships: Map<string, string>;
  /** Media filename original -> filename reconciliado */
  media: Map<string, string>;
};

/**
 * Resultado de reconciliación de un tipo de recurso
 */
export type ReconciliationResult = {
  /** IDs mapeados */
  idMap: Map<string, string>;
  /** Elementos reconciliados */
  reconciled: any[];
  /** Warnings generados */
  warnings: string[];
};
