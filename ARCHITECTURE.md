# Arquitectura de docx-fusion 🏗️

## Visión general

**docx-fusion** sigue los principios SOLID y una arquitectura de capas clara, inspirada en **marie-kondocx**.

## Principios SOLID aplicados

### Single Responsibility Principle (SRP)
Cada módulo tiene una única responsabilidad:
- `DocxReader`: Solo leer y parsear DOCX
- `StylesReconciler`: Solo reconciliar estilos
- `NumberingReconciler`: Solo reconciliar numeraciones
- `FusionService`: Solo orquestar (no reconcilia directamente)

### Open/Closed Principle (OCP)
- Agregar nuevos reconciliadores no requiere modificar `FusionService`
- Extender con nuevos tipos de archivos (headers/footers) es trivial

### Liskov Substitution Principle (LSP)
- Todos los reconciliadores siguen la misma interfaz conceptual
- Retornan `ReconciliationResult` consistente

### Interface Segregation Principle (ISP)
- Interfaces pequeñas y específicas (`IdMap`, `ReconciliationResult`)
- No hay interfaces monolíticas

### Dependency Inversion Principle (DIP)
- `FusionService` depende de `Logger` (abstracción), no de `pino` directamente
- Reconciliadores inyectados como dependencias

## Capas de la arquitectura

```
┌─────────────────────────────────────────────┐
│              CLI Layer                      │
│  (cli.ts, index.ts)                        │
│  - Parsea argumentos                        │
│  - Valida inputs                            │
│  - Muestra resultados                       │
└─────────────────┬───────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────┐
│           Service Layer                     │
│  (FusionService.ts)                        │
│  - Orquesta fusión                          │
│  - Coordina reconciliadores                 │
│  - Genera reportes                          │
└─────────────────┬───────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────┐
│        Reconciliation Layer                 │
│  (reconcilers/*)                            │
│  - StylesReconciler                         │
│  - NumberingReconciler                      │
│  - RelationshipsReconciler                  │
│  - MediaReconciler                          │
│  - DocumentReconciler                       │
└─────────────────┬───────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────┐
│             I/O Layer                       │
│  (io/*)                                     │
│  - DocxReader (lee DOCX)                    │
│  - Docx (wrapper JSZip)                     │
│  - Xml (parse/build)                        │
└─────────────────┬───────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────┐
│          External Libraries                 │
│  - jszip (ZIP)                              │
│  - xml2js (XML parsing)                     │
│  - pino (logging)                           │
└─────────────────────────────────────────────┘
```

## Flujo de datos

```
Input DOCXs → DocxReader → DocxStructure[]
                              │
                              ▼
                        FusionService
                              │
           ┌──────────────────┼──────────────────┐
           │                  │                  │
           ▼                  ▼                  ▼
    StylesReconciler  NumberingReconciler  MediaReconciler
           │                  │                  │
           └──────────────────┼──────────────────┘
                              │
                              ▼
                    DocumentReconciler
                   (actualiza referencias)
                              │
                              ▼
                      Merge + Build
                              │
                              ▼
                        Output DOCX
```

## Estrategia de reconciliación

### 1. Estilos (StylesReconciler)

**Regla:** El template base (doc 0) define los estilos maestros

```
Doc 1: Normal, Heading1, Heading2
Doc 2: Normal*, Heading1*, Custom1
Doc 3: Normal*, MyStyle

Resultado:
- Normal (del doc 1, doc 2 y 3 lo reusan)
- Heading1 (del doc 1, doc 2 lo reutiliza)
- Heading2 (del doc 1)
- doc2_Custom1 (único del doc 2, renombrado)
- doc3_MyStyle (único del doc 3, renombrado)
```

**Mapeo de IDs:**
```typescript
doc1.idMap.styles = {
  "Normal" → "Normal",
  "Heading1" → "Heading1"
}

doc2.idMap.styles = {
  "Normal" → "Normal",  // Reutiliza
  "Heading1" → "Heading1",  // Reutiliza
  "Custom1" → "doc2_Custom1"  // Renombrado
}
```

### 2. Numeraciones (NumberingReconciler)

**Regla:** Reasignación secuencial global de IDs

```
Doc 1: abstractNumId=0, numId=1
Doc 2: abstractNumId=0, numId=1
Doc 3: abstractNumId=1, numId=2

Resultado:
- abstractNumId: 0, 1, 2
- numId: 0, 1, 2
```

**Mapeo de IDs:**
```typescript
doc1.idMap.numberings = { "1" → "0" }
doc2.idMap.numberings = { "1" → "1" }
doc3.idMap.numberings = { "2" → "2" }
```

### 3. Media (MediaReconciler)

**Regla:** Prefijo por documento

```
Doc 1: word/media/image1.png
Doc 2: word/media/image1.png
Doc 3: word/media/logo.jpg

Resultado:
- word/media/image1.png (doc 1, sin prefijo)
- word/media/doc2_image1.png (doc 2)
- word/media/doc3_logo.jpg (doc 3)
```

### 4. Relaciones (RelationshipsReconciler)

**Regla:** rIds secuenciales + actualización de targets

```
Doc 1: rId1→media/image1.png, rId2→styles.xml
Doc 2: rId1→media/image1.png, rId2→numbering.xml

Resultado:
- rId1→media/image1.png
- rId2→styles.xml
- rId3→media/doc2_image1.png  (target actualizado)
- rId4→numbering.xml
```

### 5. Contenido (DocumentReconciler)

**Operación:** Actualizar referencias según mapeos

```xml
<!-- Doc 2 original -->
<w:p>
  <w:pPr>
    <w:pStyle w:val="Normal"/>  <!-- styleId -->
    <w:numPr>
      <w:numId w:val="1"/>     <!-- numId -->
    </w:numPr>
  </w:pPr>
  <w:r>
    <w:drawing>
      <a:blip r:embed="rId1"/>  <!-- rId -->
    </w:drawing>
  </w:r>
</w:p>

<!-- Doc 2 después de actualizar referencias -->
<w:p>
  <w:pPr>
    <w:pStyle w:val="Normal"/>  <!-- Sin cambio (estilo reutilizado) -->
    <w:numPr>
      <w:numId w:val="1"/>      <!-- Actualizado según mapeo -->
    </w:numPr>
  </w:pPr>
  <w:r>
    <w:drawing>
      <a:blip r:embed="rId3"/>  <!-- Actualizado según mapeo -->
    </w:drawing>
  </w:r>
</w:p>
```

## Manejo de errores

### Estrategia defensiva

1. **Validación temprana** (CLI)
   - Archivos existen
   - Mínimo 2 archivos
   - Extensión .docx válida

2. **Try-catch en cada etapa**
   - Captura errores por etapa
   - Reporta en qué etapa falló
   - Logs detallados del error

3. **Warnings no bloquean**
   - Warnings se acumulan
   - Proceso continúa
   - Se reportan al final

4. **Rollback no implementado** (by design)
   - Cada etapa es inmutable (no modifica input)
   - Solo se genera output al final
   - Si falla, no hay output corrupto

## Logging detallado

### Niveles de log

**INFO** (default):
```
✅ DOCX [0] leído exitosamente
🎨 Reconciliando estilos del documento [1]
✅ Estilos reconciliados - 45 estilos únicos
```

**DEBUG** (verbose):
```
📝 XML CRUDO contiene AlternateContent
🔍 Procesando mc:AlternateContent #1
Estilo reconciliado: Heading1
Estilo renombrado: Normal -> doc2_Normal
Media reconciliado: word/media/image1.png -> word/media/doc2_image1.png
```

### Estructura de logs

```json
{
  "level": "info",
  "time": "2024-01-15T10:30:01.234Z",
  "msg": "Estilos reconciliados del documento [1]",
  "docIndex": 1,
  "originalCount": 20,
  "reconciledCount": 15,
  "duplicatesSkipped": 5
}
```

## Performance

### Optimizaciones

1. **Lazy parsing**: Solo parsea lo necesario
2. **Streaming**: Media files se copian como buffers
3. **Memoization**: Estilos deduplicados se cachean
4. **Parallel processing**: Potencial para paralelizar lectura de docs

### Benchmarks esperados

- 2 docs (10MB c/u): ~1-2s
- 5 docs (10MB c/u): ~3-5s
- 10 docs (10MB c/u): ~8-12s

*Depende de complejidad (estilos, media, numeraciones)*

## Testing (futuro)

### Unit tests
- Cada reconciliador por separado
- Casos edge: estilos duplicados, IDs inválidos
- Mocking de I/O

### Integration tests
- Fusión end-to-end con DOCX reales
- Validación de output con Word API

### Snapshot tests
- Comparar XML generado vs esperado
- Detectar regresiones

## Extensibilidad

### Agregar nuevo reconciliador

1. Crear `src/reconcilers/NewReconciler.ts`:
```typescript
export class NewReconciler {
  constructor(private log: Logger) {}

  reconcile(data: any, docIndex: number): ReconciliationResult {
    // Implementación
  }
}
```

2. Instanciar en `FusionService.ts`:
```typescript
this.newReconciler = new NewReconciler(log);
```

3. Usar en pipeline:
```typescript
await this.measureStage("XX-new-stage", async () => {
  return await this.reconcileNew(structures);
});
```

### Agregar nueva opción CLI

1. Agregar tipo en `types.ts`:
```typescript
export type FusionOptions = {
  // ...
  myNewOption: boolean;
};
```

2. Agregar flag en `cli.ts`:
```typescript
.option("myNewOption", {
  type: "boolean",
  default: false,
  describe: "Mi nueva opción"
})
```

3. Usar en `FusionService.ts`:
```typescript
if (this.options.myNewOption) {
  // Lógica
}
```

---

**Diseño limpio, mantenible y extensible** 🚀
