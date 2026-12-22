/** The few parts of pdfmake this folder uses; the package ships no types. */
declare module 'pdfmake/build/pdfmake' {
  interface PdfDocument {
    getBlob(): Promise<Blob>;
    getBuffer(): Promise<Uint8Array>;
  }
  const pdfMake: {
    createPdf(definition: Record<string, unknown>): PdfDocument;
    addVirtualFileSystem(vfs: Record<string, unknown>): void;
  };
  export default pdfMake;
}

declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, unknown>;
  export default vfs;
}
