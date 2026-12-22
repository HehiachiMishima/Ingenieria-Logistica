/**
 * Copia una imagen PNG al portapapeles; false si el navegador no puede o no da
 * permiso. Hay que llamarla en el mismo clic: recibe cómo generar la imagen (no
 * el archivo ya listo) porque Safari exige escribir en el portapapeles antes de
 * esperar nada.
 */
export async function copiarImagen(generar: () => Promise<Blob>): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': generar() })]);
    return true;
  } catch {
    return false;
  }
}
