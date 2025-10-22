#!/bin/bash

# Script de prueba para fusión de documentos DOCX
# Uso: ./test-fusion.sh [base_template] [anexo]

set -e

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Directorio de trabajo
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

# Verificar que el proyecto está compilado
if [ ! -d "dist" ]; then
    echo -e "${YELLOW}Compilando proyecto...${NC}"
    npm run build
fi

# Argumentos por defecto
BASE_TEMPLATE="${1:-templates/base-template/template-cheque.docx}"
ANEXO="${2:-templates/annexes/anexo-owner-dof-persona-natural.docx}"

# Nombre del archivo de salida
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
OUTPUT="results/test-fusion-${TIMESTAMP}.docx"
REPORT="results/test-fusion-${TIMESTAMP}.json"

echo -e "${GREEN}===========================================${NC}"
echo -e "${GREEN}   PRUEBA DE FUSIÓN DE DOCUMENTOS DOCX${NC}"
echo -e "${GREEN}===========================================${NC}"
echo ""
echo -e "📄 Base template: ${YELLOW}${BASE_TEMPLATE}${NC}"
echo -e "📎 Anexo:         ${YELLOW}${ANEXO}${NC}"
echo -e "💾 Output:        ${YELLOW}${OUTPUT}${NC}"
echo ""

# Ejecutar fusión con logging verbose
echo -e "${GREEN}🚀 Iniciando fusión...${NC}"
node dist/cli.js fuse -v \
  -i "${BASE_TEMPLATE}" "${ANEXO}" \
  -o "${OUTPUT}" \
  -r "${REPORT}"

echo ""
echo -e "${GREEN}===========================================${NC}"
echo -e "${GREEN}   VALIDACIÓN DEL RESULTADO${NC}"
echo -e "${GREEN}===========================================${NC}"
echo ""

# Verificar que el archivo se creó
if [ ! -f "${OUTPUT}" ]; then
    echo -e "${RED}❌ ERROR: No se generó el archivo de salida${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Archivo generado exitosamente${NC}"
ls -lh "${OUTPUT}"
echo ""

# Validar integridad del ZIP
echo -e "${YELLOW}🔍 Validando integridad del archivo ZIP...${NC}"
if unzip -t "${OUTPUT}" > /dev/null 2>&1; then
    echo -e "${GREEN}✅ ZIP íntegro - sin errores de compresión${NC}"
else
    echo -e "${RED}❌ ERROR: El archivo ZIP está corrupto${NC}"
    exit 1
fi
echo ""

# Validar XMLs internos
echo -e "${YELLOW}🔍 Validando XMLs internos...${NC}"

# Validar document.xml
if unzip -p "${OUTPUT}" word/document.xml | xmllint --noout - 2>&1; then
    echo -e "${GREEN}✅ document.xml válido${NC}"
else
    echo -e "${RED}❌ ERROR: document.xml inválido${NC}"
    exit 1
fi

# Validar styles.xml
if unzip -p "${OUTPUT}" word/styles.xml | xmllint --noout - 2>&1; then
    echo -e "${GREEN}✅ styles.xml válido${NC}"
else
    echo -e "${RED}❌ ERROR: styles.xml inválido${NC}"
    exit 1
fi

# Validar numbering.xml (si existe)
if unzip -l "${OUTPUT}" | grep -q "word/numbering.xml"; then
    if unzip -p "${OUTPUT}" word/numbering.xml | xmllint --noout - 2>&1; then
        echo -e "${GREEN}✅ numbering.xml válido${NC}"
    else
        echo -e "${RED}❌ ERROR: numbering.xml inválido${NC}"
        exit 1
    fi
fi

# Validar document.xml.rels
if unzip -p "${OUTPUT}" word/_rels/document.xml.rels | xmllint --noout - 2>&1; then
    echo -e "${GREEN}✅ document.xml.rels válido${NC}"
else
    echo -e "${RED}❌ ERROR: document.xml.rels inválido${NC}"
    exit 1
fi

echo ""
echo -e "${GREEN}===========================================${NC}"
echo -e "${GREEN}   RESUMEN${NC}"
echo -e "${GREEN}===========================================${NC}"
echo ""

# Mostrar estadísticas del reporte si existe
if [ -f "${REPORT}" ]; then
    echo -e "${YELLOW}📊 Estadísticas de fusión:${NC}"
    cat "${REPORT}" | grep -A 10 '"stats"' | head -12
    echo ""
fi

echo -e "${GREEN}✅ TODAS LAS VALIDACIONES PASARON${NC}"
echo -e "${GREEN}✅ El documento fusionado NO está corrupto${NC}"
echo ""
echo -e "💡 Para verificar manualmente, abre el archivo:"
echo -e "   ${YELLOW}${OUTPUT}${NC}"
echo ""
echo -e "${GREEN}===========================================${NC}"
