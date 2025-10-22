import { parseStringPromise, Builder } from "xml2js";

/**
 * Parser robusto usando xml2js (más estable que fast-xml-parser)  
 * Usando configuración DEFAULT de xml2js para máxima compatibilidad
 */
const parserOptions = {
  // Usar defaults de xml2js - no configurar nada especial
};/**
 * Builder para generar XML desde objetos
 */
const builder = new Builder({
  xmldec: { version: "1.0", encoding: "UTF-8", standalone: true },
  renderOpts: { pretty: false, indent: "", newline: "" },
  headless: true, // No agregar declaración XML
  attrkey: "$",
  charkey: "_",
  rootName: "root"
});

/**
 * Parse XML string a objeto
 * @throws Error si el XML es inválido
 */
export async function parse(xml: string): Promise<any> {
  try {
    // Remover declaración XML si existe para evitar conflictos
    let cleanXml = xml.trim();
    if (cleanXml.startsWith("<?xml")) {
      const endIndex = cleanXml.indexOf("?>");
      if (endIndex !== -1) {
        cleanXml = cleanXml.substring(endIndex + 2).trim();
      }
    }

    const result = await parseStringPromise(cleanXml, parserOptions);
    return result;
  } catch (error) {
    throw new Error(`Error parseando XML: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Build objeto a XML string
 */
export function build(obj: any): string {
  try {
    // Limpiar undefined values que causan crash en xml2js Builder
    const cleanObj = cleanUndefinedValues(obj);
    
    let xml = builder.buildObject(cleanObj);

    // Limpiar artefactos innecesarios
    xml = xml.replace(/^<\?xml[^>]*\?>\s*/, "");
    xml = xml.replace(/<root>/g, "").replace(/<\/root>/g, "");

    return xml;
  } catch (error) {
    throw new Error(`Error construyendo XML: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Limpia recursivamente valores undefined de un objeto para evitar crashes en xml2js Builder
 */
function cleanUndefinedValues(obj: any): any {
  if (obj === null || obj === undefined) {
    return undefined;
  }

  if (Array.isArray(obj)) {
    return obj
      .map(cleanUndefinedValues)
      .filter(item => item !== undefined);
  }

  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const [key, value] of Object.entries(obj)) {
      // Handle special xml2js text nodes
      if (key === '#text' && (value === undefined || value === null || value === '')) {
        continue; // Skip empty text nodes
      }
      
      const cleanedValue = cleanUndefinedValues(value);
      if (cleanedValue !== undefined) {
        cleaned[key] = cleanedValue;
      }
    }
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }

  return obj;
}

/**
 * Helper para obtener valor de atributo de forma segura
 */
export function getAttr(element: any, attrName: string): string | undefined {
  return element?.$?.[attrName];
}

/**
 * Helper para setear valor de atributo
 */
export function setAttr(element: any, attrName: string, value: string): void {
  if (!element.$) {
    element.$ = {};
  }
  element.$[attrName] = value;
}

/**
 * Helper para obtener hijos de un elemento de forma segura
 * Funciona con defaults de xml2js (explicitArray: true)
 */
export function getChildren(element: any, childName?: string): any[] {
  if (!element || typeof element !== 'object') {
    return [];
  }

  const children: any[] = [];
  
  for (const [key, value] of Object.entries(element)) {
    // Saltar atributos ($) y texto (_)
    if (key === '$' || key === '_') {
      continue;
    }
    
    if (childName) {
      if (key === childName) {
        // Con defaults xml2js, los valores son arrays
        return Array.isArray(value) ? value : [value];
      }
    } else {
      // Agregar todos los hijos como objetos estructurados
      if (Array.isArray(value)) {
        children.push(...value.map(item => ({ [key]: item })));
      } else {
        children.push({ [key]: value });
      }
    }
  }
  
  return children;
}

/**
 * Helper para setear hijos de un elemento
 */
export function setChildren(element: any, children: any[]): void {
  element.$$ = children;
}

/**
 * Helper para crear un elemento con nombre y atributos
 */
export function createElement(name: string, attributes: Record<string, string> = {}, children: any[] = []): any {
  return {
    "#name": name,
    $: attributes,
    $$: children
  };
}

/**
 * Clona profundamente un objeto
 */
export function deepClone(obj: any): any {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Busca elementos por nombre de tag recursivamente
 */
export function findElementsByName(element: any, tagName: string): any[] {
  const results: any[] = [];

  function walk(node: any): void {
    if (!node) return;

    if (node["#name"] === tagName) {
      results.push(node);
    }

    if (node.$$) {
      for (const child of node.$$) {
        walk(child);
      }
    }
  }

  walk(element);
  return results;
}

/**
 * Obtiene el texto de un elemento
 */
export function getText(element: any): string {
  if (!element) return "";
  if (typeof element === "string") return element;
  if (element._) return element._;
  return "";
}

/**
 * Setea el texto de un elemento
 */
export function setText(element: any, text: string): void {
  element._ = text;
}

/**
 * Construye un elemento XML a string manualmente (sin xml2js Builder)
 * Esto preserva TODOS los atributos correctamente
 */
export function buildElementToString(obj: any, tagName: string): string {
  const element = obj[tagName];
  if (!element) return "";

  // Construir atributos
  const attrs = element.$ || {};
  const attrString = Object.entries(attrs)
    .map(([key, value]) => `${key}="${String(value).replace(/"/g, '&quot;')}"`)
    .join(" ");

  const openTag = attrString ? `<${tagName} ${attrString}>` : `<${tagName}>`;

  // Construir contenido (recursivo)
  let content = "";
  for (const [key, value] of Object.entries(element)) {
    if (key === "$") continue; // Ya procesamos atributos

    if (key === "_") {
      // Texto directo
      content += String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    } else if (Array.isArray(value)) {
      // Array de elementos hijos
      for (const item of value) {
        content += buildElementToString({ [key]: item }, key);
      }
    } else if (typeof value === 'object') {
      // Objeto hijo
      content += buildElementToString({ [key]: value }, key);
    }
  }

  return `${openTag}${content}</${tagName}>`;
}
