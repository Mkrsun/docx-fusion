import JSZip from "jszip";
import { readFile, writeFile } from "node:fs/promises";

/**
 * Wrapper sobre JSZip para manejar archivos .docx
 */
export class Docx {
  private zip: JSZip;

  private constructor(zip: JSZip) {
    this.zip = zip;
  }

  /**
   * Abre un archivo .docx desde disco
   */
  static async open(path: string): Promise<Docx> {
    const buff = await readFile(path);
    const zip = await JSZip.loadAsync(buff);
    return new Docx(zip);
  }

  /**
   * Crea un DOCX vacío desde cero
   */
  static create(): Docx {
    return new Docx(new JSZip());
  }

  /**
   * Lee un archivo interno del .docx
   */
  async read(path: string): Promise<string | null> {
    const f = this.zip.file(path);
    return f ? await f.async("string") : null;
  }

  /**
   * Lee un archivo binario interno del .docx
   */
  async readBinary(path: string): Promise<Buffer | null> {
    const f = this.zip.file(path);
    return f ? await f.async("nodebuffer") : null;
  }

  /**
   * Escribe un archivo interno del .docx
   */
  write(path: string, content: string): void {
    this.zip.file(path, content);
  }

  /**
   * Escribe un archivo binario interno del .docx
   */
  writeBinary(path: string, content: Buffer): void {
    this.zip.file(path, content);
  }

  /**
   * Elimina un archivo interno del .docx
   */
  delete(path: string): void {
    this.zip.remove(path);
  }

  /**
   * Verifica si existe un archivo interno
   */
  exists(path: string): boolean {
    return !!this.zip.file(path);
  }

  /**
   * Lista archivos internos con un prefijo dado
   */
  list(prefix = ""): string[] {
    return Object.keys(this.zip.files)
      .filter(p => p.startsWith(prefix) && !p.endsWith("/"));
  }

  /**
   * Obtiene todos los nombres de archivos
   */
  getAllFiles(): string[] {
    return Object.keys(this.zip.files).filter(p => !p.endsWith("/"));
  }

  /**
   * Guarda el .docx a disco
   */
  async saveAs(path: string): Promise<void> {
    const buff = await this.zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 9 }
    });
    await writeFile(path, buff);
  }

  /**
   * Clona el DOCX actual
   */
  async clone(): Promise<Docx> {
    const buff = await this.zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 9 }
    });
    const zip = await JSZip.loadAsync(buff);
    return new Docx(zip);
  }
}
