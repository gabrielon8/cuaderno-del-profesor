import { describe, expect, it } from 'vitest';
// @ts-ignore: módulo suelto de la app «Mis tickets» (public/tickets)
import { leerTexto } from '../../public/tickets/leer.js';

describe('Mis tickets: leer el texto de un ticket', () => {
  it('factura de una lavadora', () => {
    const r = leerTexto('MEDIA MARKT ALCALA\nFactura simplificada: T123-00456\nFecha: 05/12/2026 18:22\nLAVADORA BOSCH WAN28 449,00\nBase imponible 371,07\nIVA 21% 77,93\nTOTAL A PAGAR 449,00 €\nTarjeta 449,00\nDevoluciones: 30 días', '2026-12-23');
    expect(r).toMatchObject({ producto: 'Lavadora', categoria: 'Electrodomésticos', tienda: 'MediaMarkt', fecha: '2026-12-05', total: 449, garantiaMeses: 36, devolucionHasta: '2027-01-04', seguro: true });
  });
  it('supermercado: una plancha es comida, y el total va en otra línea', () => {
    const r = leerTexto('MERCADONA, S.A.\n02/12/26 19:01\n1 PAN PLANCHA 1,20\n2 LECHE 0,95 1,90\nTOTAL (€)\n1.003,10\nENTREGADO 1.010,00\nCAMBIO 6,90', '2026-12-23');
    expect(r).toMatchObject({ producto: 'Compra de alimentación', categoria: 'Alimentación', total: 1003.1, fecha: '2026-12-02', garantiaMeses: 0, seguro: true });
  });
  it('si no sabe qué es, lo dice en vez de inventar', () => {
    expect(leerTexto('Comercial Pérez\nVarios 10,00\nTotal 10,00', '2026-12-23')).toMatchObject({ seguro: false, fecha: null, total: 10 });
    expect(leerTexto('', '2026-12-23').seguro).toBe(false);
  });
});
