import { cuitConGuiones } from '../../shared/cuit';
import { centavosAMonto } from '../../shared/dinero';
import { NOMBRE_PROVINCIA } from '../../shared/direccion';
import { TEXTO_CONDICION_IVA as CONDICION } from '../../shared/pdf';
import { DOCUMENTO, MEDIO } from '../comprobantes/textos';
import type { CambioDeVenta } from './edicion-venta.entity';
import { lineasDe, type Venta } from './venta.entity';

/** Datos de una venta que una edición puede modificar, escritos como se muestran. */
interface Foto {
  /** Por variante. */
  lineas: Map<number, { producto: string; atributos: string; cantidad: string; precio: string; descuento: string }>;
  datos: [dato: string, valor: string | null][];
  /** Por número de cuota; solo en una venta mayorista. */
  cuotas: Map<number, string>;
}

const formatoImporte = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const formatoPorcentaje = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** Importe como se muestra en el sistema: «$14.900» o «$14.900,50». */
function importe(centavos: number): string {
  const monto = centavosAMonto(centavos);
  return `$${centavos % 100 === 0 ? formatoImporte.format(monto) : monto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
}

function identificacionDe(venta: Venta): string | null {
  if (venta.cuitReceptor) return `CUIT ${cuitConGuiones(venta.cuitReceptor)}`;
  return venta.tipoDocumentoReceptor && venta.numeroDocumentoReceptor
    ? `${DOCUMENTO[venta.tipoDocumentoReceptor]} ${venta.numeroDocumentoReceptor}`
    : null;
}

function direccionDe(venta: Venta): string | null {
  const d = venta.direccionDestino;
  if (!venta.nombreDestinatario || !d) return null;
  const piso = [d.piso && `piso ${d.piso}`, d.departamento && `depto. ${d.departamento}`].filter(Boolean).join(', ');
  return [`${d.calle} ${d.numero}`, piso, `${d.codigoPostal} ${d.localidad}`, NOMBRE_PROVINCIA[d.provincia]].filter(Boolean).join(', ');
}

/** Dato de una fecha sin hora: `2026-12-31` → «31/12/2026». */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** Fotografía de los datos editables. Requiere cargados el medio de pago, las cuotas y las líneas con su producto. */
export function fotografiar(venta: Venta): Foto {
  return {
    lineas: new Map(
      lineasDe(venta).map((linea) => {
        const { variante } = linea;
        return [
          variante.id,
          {
            producto: variante.producto.nombre,
            atributos: [variante.color, variante.material, variante.tamanio].filter(Boolean).join(', '),
            cantidad: String(linea.cantidad),
            precio: importe(linea.precioUnitarioVendido),
            descuento: `${formatoPorcentaje.format(linea.descuentoAplicado)} %`,
          },
        ];
      }),
    ),
    datos: [
      ['Envío', importe(venta.totalEnvio)],
      ['Destinatario', venta.nombreDestinatario ?? null],
      ['Teléfono de contacto', venta.telefonoContacto ?? null],
      ['Correo electrónico del destinatario', venta.emailDestinatario ?? null],
      [
        'Documento del destinatario',
        venta.tipoDocumentoDestinatario && venta.numeroDocumentoDestinatario
          ? `${venta.tipoDocumentoDestinatario} ${venta.numeroDocumentoDestinatario}`
          : null,
      ],
      ['Dirección de entrega', direccionDe(venta)],
      ['Comprador', venta.razonSocialReceptor ?? null],
      ['Documento del comprador', identificacionDe(venta)],
      ['Condición frente al IVA', venta.condicionIvaReceptor ? CONDICION[venta.condicionIvaReceptor] : null],
      ['Domicilio comercial del comprador', venta.domicilioReceptor ?? null],
      ['Medio de pago', MEDIO[venta.medioPago.nombre]],
      ['Total', importe(venta.totalNeto)],
    ],
    cuotas: new Map(
      venta.clienteMayorista
        ? venta.cuotas.getItems().map((c) => [c.numeroCuota, `${importe(c.importe)}, vence el ${dia(c.fechaVencimiento)}`])
        : [],
    ),
  };
}

/** Datos que difieren entre dos fotografías de una venta, en el orden en que se muestran. */
export function cambiosEntre(antes: Foto, despues: Foto): CambioDeVenta[] {
  const cambios: CambioDeVenta[] = [];
  const unidades = (cantidad: string) => `${cantidad} ${cantidad === '1' ? 'unidad' : 'unidades'}`;

  for (const varianteId of new Set([...antes.lineas.keys(), ...despues.lineas.keys()])) {
    const previa = antes.lineas.get(varianteId);
    const nueva = despues.lineas.get(varianteId);
    const { producto, atributos } = (nueva ?? previa)!;
    const detalle = atributos ? `${producto} (${atributos})` : producto;
    const registrar = (dato: string, anterior: string | null, nuevo: string | null) => {
      if (anterior !== nuevo) cambios.push({ dato, detalle, anterior, nuevo });
    };
    if (!previa || !nueva) {
      registrar(
        nueva ? 'Producto agregado' : 'Producto quitado',
        previa ? `${unidades(previa.cantidad)} a ${previa.precio}` : null,
        nueva ? `${unidades(nueva.cantidad)} a ${nueva.precio}` : null,
      );
      continue;
    }
    registrar('Cantidad', previa.cantidad, nueva.cantidad);
    registrar('Precio por unidad', previa.precio, nueva.precio);
    registrar('Descuento', previa.descuento, nueva.descuento);
  }

  antes.datos.forEach(([dato, anterior], indice) => {
    const nuevo = despues.datos[indice]![1];
    if (anterior !== nuevo) cambios.push({ dato, detalle: null, anterior, nuevo });
  });
  for (const numero of [...new Set([...antes.cuotas.keys(), ...despues.cuotas.keys()])].sort((a, b) => a - b)) {
    const anterior = antes.cuotas.get(numero) ?? null;
    const nuevo = despues.cuotas.get(numero) ?? null;
    if (anterior !== nuevo) cambios.push({ dato: `Cuota ${numero}`, detalle: null, anterior, nuevo });
  }
  return cambios;
}
