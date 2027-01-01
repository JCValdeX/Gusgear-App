/**
 * Versiones de Gusgear, la más nueva primero. Es lo que ven los dueños en Ajustes.
 *
 * Antes de publicar algo nuevo se agrega una versión arriba (y el mismo número en
 * package.json; si no coinciden, la compilación falla):
 * - Funciones nuevas: sube el número de en medio (1.1.0 → 1.2.0).
 * - Solo arreglos: sube el último (1.2.0 → 1.2.1).
 * Los cambios se escriben como los entendería el dueño de un negocio.
 */
export const VERSIONS = [
  {
    version: '1.7.0',
    date: '2026-12-31',
    changes: [
      'El detalle de cada corte de caja trae un mini resumen del turno: pedidos atendidos, ticket promedio, tiempo por pedido, aquí vs para llevar, productos vendidos y la hora más fuerte.',
      'También muestra cómo te pagaron, las ventas por hora, lo más vendido y el dinero del turno, renglón por renglón.',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-31',
    changes: [
      'En Ajustes puedes poner la comisión que te cobra la terminal por pagos con tarjeta y elegir quién la paga: tu cliente (se suma a su total y sale en su ticket) o tu negocio.',
      'El corte de caja y el resumen muestran cuánto se quedó la terminal y cuánto te queda.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-27',
    changes: [
      'El ticket digital sale de una impresora y tu cliente puede jalar el papel para cortarlo.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-27',
    changes: [
      'Menú nuevo: cada producto con su foto grande, su descripción y su categoría en color.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-26',
    changes: ['Borra del historial un corte de caja que se abrió por error (si no tuvo ventas).'],
  },
  {
    version: '1.2.0',
    date: '2026-12-26',
    changes: ['El ticket muestra el subtotal y el IVA (16 %) incluido en tus precios.'],
  },
  {
    version: '1.1.0',
    date: '2026-12-26',
    changes: [
      'En Ajustes ves qué versión de Gusgear tienes y qué hay de nuevo.',
      'Cuando sale una versión nueva, la app te avisa para que actualices.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-26',
    changes: [
      'Caja nueva: cada pedido muestra su tiempo, sus productos y el total.',
      'Detalle del pedido: agrega productos, márcalo listo, imprime la pre-cuenta y cobra.',
      'Al cobrar ves el cambio y eliges el ticket: digital (QR o WhatsApp), impreso o sin ticket.',
      'Los tickets digitales se pueden abrir durante 60 días.',
      'Recupera tu contraseña con un código por correo.',
    ],
  },
] as const

export const CURRENT_VERSION = VERSIONS[0]
