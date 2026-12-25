import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import { supabase } from '@/lib/supabase';
import { formatFechaLarga } from '@/utils/format';
import type { CursoResumen, NotaDetalle } from '@/types/database';

function nombreParaCertificado(nombre: string): string {
  const partes = nombre.split(',').map((parte) => parte.trim());
  const completo = partes.length === 2 ? `${partes[1]} ${partes[0]}` : nombre.trim();
  return completo
    .toLocaleLowerCase('es')
    .replace(/(^|[\s-])([a-záéíóúüñ])/g, (_, separador: string, letra: string) =>
      `${separador}${letra.toLocaleUpperCase('es')}`);
}

function nombreArchivo(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

function ajustarTamano(font: PDFFont, texto: string, maximo: number, inicial: number) {
  let tamano = inicial;
  while (tamano > 8 && font.widthOfTextAtSize(texto, tamano) > maximo) tamano -= 1;
  return tamano;
}

export async function descargarCertificado(curso: CursoResumen, nota: NotaDetalle): Promise<void> {
  if (nota.estado_academico !== 'aprobado') throw new Error('El certificado solo está disponible para estudiantes aprobados');
  if (!curso.certificado_plantilla_path) throw new Error('El curso no tiene una plantilla de certificado');

  const firmado = await supabase.storage
    .from('certificados')
    .createSignedUrl(curso.certificado_plantilla_path, 60);
  if (firmado.error || !firmado.data?.signedUrl) throw firmado.error ?? new Error('No se pudo abrir la plantilla');

  const respuesta = await fetch(firmado.data.signedUrl);
  if (!respuesta.ok) throw new Error('No se pudo descargar la plantilla del certificado');

  const pdf = await PDFDocument.load(await respuesta.arrayBuffer());
  const pagina = pdf.getPages()[0];
  if (!pagina) throw new Error('La plantilla no tiene páginas');

  const { width, height } = pagina.getSize();
  const escalaX = width / 841.8898;
  const escalaY = height / 623.6221;
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontNormal = await pdf.embedFont(StandardFonts.Helvetica);
  const blanco = rgb(1, 1, 1);

  const estudiante = nombreParaCertificado(nota.estudiante_nombre);
  const inicio = formatFechaLarga(curso.fecha_inicio);
  const fin = formatFechaLarga(curso.fecha_fin);
  const periodo = curso.certificado_periodo?.trim()
    ? `dentro de Escuela de Liderazgo periodo ${curso.certificado_periodo.trim().replace(/^periodo\s*/i, '')} inicio ${inicio} al ${fin}`
    : `dentro de Escuela de Liderazgo inicio ${inicio} al ${fin}`;

  const tapar = (x: number, y: number, w: number, h: number) => {
    pagina.drawRectangle({
      x: x * escalaX,
      y: y * escalaY,
      width: w * escalaX,
      height: h * escalaY,
      color: blanco,
    });
  };

  tapar(48, 345, 520, 70);
  pagina.drawText(estudiante, {
    x: 55 * escalaX,
    y: 370 * escalaY,
    size: ajustarTamano(font, estudiante, 520 * escalaX, 22 * escalaY),
    font,
    color: rgb(0.10, 0.25, 0.48),
  });

  const clases = `ha completado ${curso.numero_sesiones} clases del curso`;
  pagina.drawText(clases, {
    x: 55 * escalaX,
    y: 330 * escalaY,
    size: ajustarTamano(fontNormal, clases, 520 * escalaX, 13 * escalaY),
    font: fontNormal,
    color: rgb(0.38, 0.40, 0.42),
  });

  pagina.drawText(curso.nombre, {
    x: 55 * escalaX,
    y: 285 * escalaY,
    size: ajustarTamano(font, curso.nombre, 520 * escalaX, 23 * escalaY),
    font,
    color: rgb(0.10, 0.38, 0.66),
  });

  tapar(248, 245, 300, 38);
  pagina.drawText(periodo, {
    x: 55 * escalaX,
    y: 262 * escalaY,
    size: ajustarTamano(fontNormal, periodo, 620 * escalaX, 12 * escalaY),
    font: fontNormal,
    color: rgb(0.30, 0.34, 0.38),
  });

  const blob = new Blob([await pdf.save()], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${nombreArchivo(curso.nombre)}_${nombreArchivo(estudiante)}.pdf`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}
