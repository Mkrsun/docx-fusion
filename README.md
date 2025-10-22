# docx-fusion 🔗

**Fusión robusta de múltiples archivos DOCX en uno solo** - A prueba de corrupción

> Combina 1, 2, 3, 4... hasta N documentos DOCX de manera secuencial y sin errores

## 🎯 Características

- ✅ **Fusión secuencial** de múltiples DOCX en un solo comando
- ✅ **Reconciliación inteligente** de estilos, numeraciones, relaciones y media
- ✅ **A prueba de corrupción** - Evita duplicados y conflictos de IDs
- ✅ **Logging masivo y detallado** en cada etapa para debugging
- ✅ **Compatible con marie-kondocx** - Diseñado para DOCX previamente limpiados
- ✅ **Binario compilado con Bun** para fácil distribución
- ✅ **Return directo** perfecto para PHP u otros entornos

## 🏗️ Arquitectura SOLID

Siguiendo los principios de **marie-kondocx**, este proyecto implementa:

- **Single Responsibility**: Cada reconciliador tiene una única responsabilidad
- **Open/Closed**: Fácil agregar nuevos reconciliadores sin modificar código existente
- **Dependency Inversion**: Logging y I/O inyectados como dependencias

### Módulos principales

```
src/
  cli.ts                           ← CLI con yargs (comandos fuse y run)
  index.ts                         ← Punto de entrada principal
  core/
    FusionService.ts               ← Orquestador principal de la fusión
    types.ts                       ← Tipos TypeScript
  io/
    Docx.ts                        ← Wrapper sobre JSZip
    DocxReader.ts                  ← Lee y parsea estructura DOCX
    Xml.ts                         ← Parser/Builder XML con xml2js
  reconcilers/                     ← Reconciliadores por tipo
    StylesReconciler.ts            ← Estilos (template base manda)
    NumberingReconciler.ts         ← Numeraciones (reasignación de IDs)
    RelationshipsReconciler.ts     ← Relaciones (rIds únicos)
    MediaReconciler.ts             ← Media files (renombrado)
    DocumentReconciler.ts          ← Actualización de referencias
  util/
    log.ts                         ← Logger con pino
```

## 📦 Instalación

```bash
cd docx-fusion
npm install
npm run build
```

### Compilar binario con Bun

```bash
npm run compile
```

Esto genera un binario `docx-fusion` listo para distribuir.

## 🚀 Uso

### Modo producción (binario)

```bash
# Fusionar 2 documentos
./docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx

# Fusionar 3 documentos
./docx-fusion fuse -i doc1.docx doc2.docx doc3.docx -o merged.docx

# Fusionar N documentos sin saltos de página
./docx-fusion fuse -i doc1.docx doc2.docx doc3.docx doc4.docx -o merged.docx --insertPageBreaks false

# Con reporte personalizado
./docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx -r my-report.json

# Verbose para debugging
./docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx -v
```

### Modo desarrollo (con Node)

```bash
# Comando run = verbose + checkpoints automáticos
npm run run -- -i doc1.docx doc2.docx -o merged.docx

# O directamente
node dist/cli.js run -i doc1.docx doc2.docx -o merged.docx
```

### Desde PHP

```php
<?php
// Ejecutar fusión desde PHP
$inputs = ['doc1.docx', 'doc2.docx', 'doc3.docx'];
$output = 'merged.docx';

$command = sprintf(
    './docx-fusion fuse -i %s -o %s',
    implode(' ', $inputs),
    escapeshellarg($output)
);

exec($command, $output_lines, $return_code);

if ($return_code === 0) {
    echo "✅ Fusión exitosa: $output\n";
} else {
    echo "❌ Error en la fusión\n";
    print_r($output_lines);
}
?>
```

### Desde Python

```python
import subprocess

inputs = ['doc1.docx', 'doc2.docx', 'doc3.docx']
output = 'merged.docx'

result = subprocess.run(
    ['./docx-fusion', 'fuse', '-i', *inputs, '-o', output],
    capture_output=True,
    text=True
)

if result.returncode == 0:
    print(f"✅ Fusión exitosa: {output}")
else:
    print(f"❌ Error: {result.stderr}")
```

## 📊 Etapas de fusión

El proceso de fusión se divide en **8 etapas secuenciales**:

### 1. **Read Documents** 📖
Lee y parsea todos los DOCX de entrada:
- `document.xml` (contenido principal)
- `styles.xml` (estilos)
- `numbering.xml` (numeraciones)
- `document.xml.rels` (relaciones)
- Headers y footers
- Archivos de media

### 2. **Reconcile Styles** 🎨
**Estrategia:** El template base (doc1) define los estilos maestros
- Documentos subsecuentes mapean sus estilos a los existentes
- Si un estilo es idéntico, se reutiliza
- Si difiere, recibe prefijo: `doc2_Heading1`, `doc3_Normal`
- **Cero duplicados** en el resultado final

### 3. **Reconcile Numbering** 🔢
Reasigna IDs de numeraciones para evitar conflictos:
- `abstractNumId`: 0, 1, 2, 3... (secuencial global)
- `numId`: 0, 1, 2, 3... (secuencial global)
- Actualiza referencias entre `w:num` y `w:abstractNum`

### 4. **Reconcile Media** 🖼️
Renombra archivos de media para prevenir colisiones:
- Doc 1: `image1.png` → `image1.png`
- Doc 2: `image1.png` → `doc2_image1.png`
- Doc 3: `image1.png` → `doc3_image1.png`

### 5. **Reconcile Relationships** 🔗
Reasigna `rIds` y actualiza targets:
- `rId1`, `rId2`, `rId3`... (secuencial global)
- Actualiza targets de media: `media/doc2_image1.png`
- Actualiza targets de headers/footers

### 6. **Update References** 🔄
Actualiza TODAS las referencias en el contenido:
- `w:pStyle` → nuevo styleId
- `w:rStyle` → nuevo styleId
- `w:numId` → nuevo numId
- `r:embed`, `r:id` → nuevo rId

### 7. **Merge Content** 📄
Fusiona el contenido de todos los documentos:
- Extrae `w:body` de cada documento
- Filtra `w:sectPr` final (se agrega uno nuevo al final)
- Inserta saltos de página entre documentos (opcional)
- Cuenta párrafos y runs

### 8. **Build Final DOCX** 🔨
Construye el archivo final:
- Escribe `document.xml` fusionado
- Escribe `styles.xml` consolidado
- Escribe `numbering.xml` consolidado
- Escribe `document.xml.rels` consolidado
- Copia archivos de media renombrados
- Genera `.docx` comprimido

## 📋 Reporte de fusión

Después de cada fusión se genera un reporte JSON detallado:

```json
{
  "startTime": "2024-01-15T10:30:00.000Z",
  "endTime": "2024-01-15T10:30:02.543Z",
  "durationMs": 2543,
  "inputs": ["doc1.docx", "doc2.docx", "doc3.docx"],
  "output": "merged.docx",
  "stats": {
    "documentsCount": 3,
    "stylesReconciled": 45,
    "numberingsReconciled": 8,
    "relationshipsReconciled": 23,
    "mediaFilesCopied": 15,
    "headersFootersReconciled": 0,
    "totalParagraphs": 456,
    "totalRuns": 1234
  },
  "stages": [
    {
      "stage": "01-read-documents",
      "durationMs": 150,
      "details": {},
      "warnings": []
    },
    // ... más etapas
  ],
  "warnings": [],
  "errors": []
}
```

## 🔍 Debugging con logs masivos

### Nivel INFO (default)

```bash
./docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx
```

Muestra:
- Inicio/fin de cada etapa
- Conteos de elementos reconciliados
- Warnings y errores

### Nivel DEBUG (verbose)

```bash
./docx-fusion fuse -i doc1.docx doc2.docx -o merged.docx -v
```

Muestra TODO:
- Cada archivo leído
- Cada ID mapeado
- Cada referencia actualizada
- Cada elemento procesado

Los logs se guardan automáticamente en:
```
logs/
  fusion-2024-01-15T10-30-00-000Z.log
```

### Checkpoints para debugging profundo

```bash
npm run run -- -i doc1.docx doc2.docx -o merged.docx
```

Genera checkpoints de cada etapa en:
```
checkpoints/
  01-read-documents.json
  02-reconcile-styles.json
  03-reconcile-numbering.json
  ...
```

## ⚠️ Prerrequisitos IMPORTANTES

**docx-fusion** está diseñado para trabajar con documentos DOCX **previamente limpiados** por **marie-kondocx**.

### ¿Por qué?

Los DOCX generados por Word contienen:
- Track changes no resueltos
- Content controls (SDT)
- Texto fragmentado
- Estilos duplicados
- Numeraciones huérfanas
- Comentarios
- Relaciones rotas

Estos problemas **causan corrupción** durante la fusión.

### Workflow recomendado

```bash
# 1. Limpiar cada documento con marie-kondocx
node marie-kondocx/dist/cli.js run -i doc1-raw.docx -o doc1-clean.docx
node marie-kondocx/dist/cli.js run -i doc2-raw.docx -o doc2-clean.docx
node marie-kondocx/dist/cli.js run -i doc3-raw.docx -o doc3-clean.docx

# 2. Fusionar los documentos limpios
./docx-fusion fuse -i doc1-clean.docx doc2-clean.docx doc3-clean.docx -o merged.docx
```

## 🛠️ Stack tecnológico

- **JSZip** (MIT) - Manejo de archivos .docx como ZIP
- **xml2js** (MIT) - Parser/Builder XML robusto y profesional
- **pino** (MIT) - Logging estructurado de alto rendimiento
- **yargs** (MIT) - CLI parsing
- **TypeScript** - Type safety
- **Bun** - Compilación a binario nativo

## 📝 Limitaciones conocidas

- **Headers/Footers**: Actualmente no se fusionan (próxima versión)
- **CustomXML**: No se procesa (esperado, marie-kondocx ya lo limpia)
- **Macros (VBA)**: No se preservan (inseguros en fusión)

## 🔜 Próximas mejoras

- [ ] Soporte para headers/footers
- [ ] Fusión de tablas de contenido
- [ ] Validador de DOCX pre-fusión
- [ ] Modo "strict" que rechaza DOCX no limpiados
- [ ] API programática (además de CLI)
- [ ] Docker image

## 📄 Licencia

MIT

## 🤝 Contribuir

PRs bienvenidos! Para cambios grandes, abre primero un issue.

## 🐛 Reportar bugs

[GitHub Issues](https://github.com/tu-usuario/docx-fusion/issues)

---

**Hecho con ❤️ para fusionar DOCX de manera profesional y sin corrupción**
