import { RequestContext, type FilterQuery } from "@mikro-orm/mysql";
import { contextoSesion } from "../../shared/auth/contexto-sesion";
import { CondicionIva } from "../../shared/condicion-iva";
import { cuitSchema } from "../../shared/cuit";
import { montoACentavos } from "../../shared/dinero";
import { direccionSchema, Provincia } from "../../shared/direccion";
import { em, emAparte } from "../../shared/db/orm";
import { ApiError } from "../../shared/http/api-error";
import { escaparLike, paginar } from "../../shared/http/paginacion";
import { logger } from "../../shared/logger";
import { TipoDocumento } from "../../shared/tipo-documento";
import { NombreMedioPago } from "../medios-pago/medio-pago.entity";
import { Usuario } from "../usuarios/usuario.entity";
import { EstadoVenta } from "../ventas/venta.entity";
import {
  ventasTiendaService,
  type CompraTiendaAlta,
} from "../ventas/ventas-tienda.service";
import type { EntregaDto, ReceptorDto } from "../ventas/ventas.schemas";
import {
  CompraTiendanube,
  EntregaCompraTiendanube,
  EstadoCompraTiendanube,
} from "./compra-tiendanube.entity";
import { VarianteTiendanube } from "./publicacion-tiendanube.entity";
import type { SincronizacionTiendanube } from "./sincronizacion-tiendanube.entity";
import type { CompraEnTienda } from "./tiendanube";
import { tiendaOnline } from "./tiendanube.cliente";
import { configuracionSincronizacion } from "./tiendanube.configuracion";
import { ERRORES } from "./tiendanube.errors";
import type { CompraPaginaDto } from "./tiendanube.schemas";
import { errorDeTiendanube, tiendanubeService } from "./tiendanube.service";

/** Permiso de la aplicación que habilita la lectura de las compras de la tienda. */
export const PERMISO_COMPRAS = "read_orders";

/** Frecuencia de la importación cuando la sincronización no tiene una configurada, en minutos. */
const FRECUENCIA_POR_DEFECTO = 5;

/** Margen con que se vuelve a leer desde la última compra procesada, por si Tiendanube informa tarde un cambio. */
const SOLAPAMIENTO_MS = 60 * 1000;

/** Resultado de una importación de compras. */
export interface ResultadoImportacion {
  /** Compras registradas como ventas. */
  registradas: number;
  /** Compras que quedaron con un problema. */
  conProblema: number;
  /** Compras que ya estaban importadas y cambiaron de estado: pagadas o canceladas. */
  actualizadas: number;
}

/** Cantidad de compras importadas en cada estado. */
export interface ConteosCompras {
  todas: number;
  pendientes: number;
  pagadas: number;
  conProblema: number;
  canceladas: number;
  descartadas: number;
}

/** La compra no puede registrarse como venta por el motivo indicado. */
class ProblemaCompra extends Error {}

/** Etiqueta de cada medio de pago que informa Tiendanube. */
const ETIQUETAS_METODO: Record<string, string> = {
  credit_card: "tarjeta de crédito",
  debit_card: "tarjeta de débito",
  wire_transfer: "transferencia bancaria",
  cash: "efectivo",
  ticket: "pago en efectivo",
  pix: "Pix",
  account_money: "dinero en cuenta",
};

/**
 * Medio de pago con que se registra la venta (decisiones de implementación, `COMPRA_TIENDANUBE`): tarjeta de crédito o
 * de débito; efectivo para los pagos en efectivo, Rapipago y Pago Fácil; y transferencia para la transferencia o el
 * depósito, Pix, el dinero en cuenta de Mercado Pago y cualquier otro medio.
 */
export function medioDeLaCompra(
  compra: Pick<CompraEnTienda, "metodoPago" | "nombreMedioPago">,
): NombreMedioPago {
  const metodo = (compra.metodoPago ?? "").toLowerCase();
  const nombre = (compra.nombreMedioPago ?? "").toLowerCase();
  if (metodo === "credit_card") return NombreMedioPago.CREDITO;
  if (metodo === "debit_card") return NombreMedioPago.DEBITO;
  if (
    ["cash", "ticket", "boleto"].includes(metodo) ||
    /rapipago|pago ?f[aá]cil|efectivo/.test(nombre)
  ) {
    return NombreMedioPago.EFECTIVO;
  }
  return NombreMedioPago.TRANSFERENCIA;
}

/** Medio de pago tal como lo informa Tiendanube: «Mercado Pago · tarjeta de crédito». */
function medioInformado(compra: CompraEnTienda): string | null {
  const metodo = compra.metodoPago
    ? (ETIQUETAS_METODO[compra.metodoPago.toLowerCase()] ?? null)
    : null;
  const partes = [compra.nombreMedioPago, metodo].filter(Boolean);
  return partes.length ? partes.join(" · ").slice(0, 150) : null;
}

/** Texto comparable: minúsculas, sin acentos ni signos. */
function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}

/** Nombres con que Tiendanube puede informar cada provincia, además del propio. */
const OTROS_NOMBRES: Record<string, Provincia> = {
  "capital federal": Provincia.CIUDAD_AUTONOMA_DE_BUENOS_AIRES,
  caba: Provincia.CIUDAD_AUTONOMA_DE_BUENOS_AIRES,
  "ciudad de buenos aires": Provincia.CIUDAD_AUTONOMA_DE_BUENOS_AIRES,
  "provincia de buenos aires": Provincia.BUENOS_AIRES,
  "gran buenos aires": Provincia.BUENOS_AIRES,
  gba: Provincia.BUENOS_AIRES,
  "tierra del fuego antartida e islas del atlantico sur":
    Provincia.TIERRA_DEL_FUEGO,
};

/** Provincia del sistema que corresponde al texto de Tiendanube, o `null` si no se reconoce. */
export function provinciaDe(texto: string): Provincia | null {
  const buscada = normalizar(texto);
  const propia = Object.values(Provincia).find(
    (provincia) => normalizar(provincia.replace(/_/g, " ")) === buscada,
  );
  return propia ?? OTROS_NOMBRES[buscada] ?? null;
}

/** Datos del comprador para la factura: consumidor final identificado con su CUIT, su CUIL o su DNI. */
function receptorDe(compra: CompraEnTienda): ReceptorDto | null {
  const nombre = (compra.comprador.razonSocial ?? compra.comprador.nombre)
    .trim()
    .slice(0, 150);
  const documento = compra.comprador.documento;
  const base: ReceptorDto = {
    cuit: null,
    razonSocial: nombre || null,
    condicionIva: CondicionIva.CONSUMIDOR_FINAL,
    tipoDocumento: null,
    numeroDocumento: null,
  };
  if (!documento) return nombre ? base : null;
  if (documento.length === 11) {
    if (!cuitSchema.safeParse(documento).success) {
      throw new ProblemaCompra(
        "El CUIT informado por el comprador no es válido.",
      );
    }
    return { ...base, cuit: documento };
  }
  if (documento.length >= 7 && documento.length <= 8) {
    return { ...base, tipoDocumento: TipoDocumento.DNI, numeroDocumento: documento };
  }
  throw new ProblemaCompra(
    "El documento informado por el comprador no corresponde a un DNI ni a un CUIT.",
  );
}

/** Datos de entrega de una compra con envío; `null` si se retira en el local. */
function entregaDe(compra: CompraEnTienda): EntregaDto | null {
  if (compra.retiro) return null;
  const direccion = compra.direccion;
  const provincia = direccion?.provincia
    ? provinciaDe(direccion.provincia)
    : null;
  if (direccion?.provincia && !provincia) {
    throw new ProblemaCompra(
      `La provincia de entrega «${direccion.provincia}» no se reconoce.`,
    );
  }
  const leida = direccionSchema.safeParse({
    calle: direccion?.calle ?? "",
    numero: direccion?.numero || "S/N",
    piso: direccion?.piso?.slice(0, 10) ?? null,
    departamento: null,
    codigoPostal: direccion?.codigoPostal ?? "",
    localidad: direccion?.localidad ?? "",
    provincia,
  });
  const destinatario = (direccion?.nombre ?? compra.comprador.nombre)
    .trim()
    .slice(0, 150);
  if (!leida.success || !destinatario) {
    throw new ProblemaCompra(
      "La dirección de entrega de la compra está incompleta o tiene un formato que no se reconoce.",
    );
  }
  const telefono = direccion?.telefono?.replace(/[^0-9+() -]/g, "").trim();
  return {
    nombreDestinatario: destinatario,
    telefonoContacto: telefono ? telefono.slice(0, 30) : null,
    direccion: leida.data,
  };
}

/** Compra lista para registrarla como venta, con el nombre de cada línea para informar un problema. */
interface CompraArmada {
  alta: CompraTiendaAlta;
  nombres: string[];
}

/**
 * Arma la venta de una compra (decisiones de implementación, `COMPRA_TIENDANUBE`): cada línea se vincula con la
 * variante del sistema por el identificador de la variante publicada, nunca por el SKU, y las líneas de una misma
 * variante se suman. Lanza `ProblemaCompra` si un producto no está vinculado, si el total no coincide o si los datos de
 * entrega o del comprador no se reconocen.
 */
async function armar(compra: CompraEnTienda): Promise<CompraArmada> {
  const lineas = compra.lineas.filter((linea) => linea.cantidad > 0);
  if (lineas.length === 0)
    throw new ProblemaCompra("La compra no tiene productos.");
  const ids = lineas.flatMap((linea) =>
    linea.varianteId ? [linea.varianteId] : [],
  );
  const vinculadas = await em().find(
    VarianteTiendanube,
    { idExterno: { $in: ids }, variante: { $ne: null } },
    { populate: ["variante"] },
  );
  const varianteDe = new Map(
    vinculadas.map((fila) => [fila.idExterno, fila.variante!.id]),
  );
  const sinVinculo = lineas.filter(
    (linea) => !linea.varianteId || !varianteDe.has(linea.varianteId),
  );
  if (sinVinculo.length > 0) {
    const nombres = [...new Set(sinVinculo.map((linea) => `«${linea.nombre}»`))];
    throw new ProblemaCompra(
      `La compra incluye productos que no están vinculados con el sistema (${nombres.join(", ")}).`,
    );
  }

  const agrupadas = new Map<
    number,
    { cantidad: number; importe: number; nombre: string }
  >();
  for (const linea of lineas) {
    const varianteId = varianteDe.get(linea.varianteId!)!;
    const actual = agrupadas.get(varianteId) ?? {
      cantidad: 0,
      importe: 0,
      nombre: linea.nombre,
    };
    actual.cantidad += linea.cantidad;
    actual.importe += montoACentavos(Number(linea.precio)) * linea.cantidad;
    agrupadas.set(varianteId, actual);
  }

  const total = montoACentavos(Number(compra.total));
  const envio = montoACentavos(Number(compra.envio));
  const bruto = [...agrupadas.values()].reduce(
    (suma, linea) => suma + linea.importe,
    0,
  );
  if (envio > total || total - envio > bruto) {
    throw new ProblemaCompra(
      "El total cobrado por Tiendanube no coincide con los productos y el envío de la compra.",
    );
  }

  const filas = [...agrupadas.entries()];
  return {
    nombres: filas.map(([, linea]) => linea.nombre),
    alta: {
      fecha: compra.fechaCreacion,
      // Con cantidades sumadas, el precio por unidad es el promedio de lo cobrado
      lineas: filas.map(([varianteId, linea]) => ({
        varianteId,
        cantidad: linea.cantidad,
        precioUnitario: Math.round(linea.importe / linea.cantidad),
      })),
      totalEnvio: envio,
      totalCobrado: total,
      medioPago: medioDeLaCompra(compra),
      receptor: receptorDe(compra),
      entrega: entregaDe(compra),
    },
  };
}

/** Motivo que se informa de un error al registrar la compra o su pago. */
function motivoDe(error: unknown, nombres: string[]): string {
  if (error instanceof ProblemaCompra) return error.message;
  if (error instanceof ApiError) {
    const campo = Object.keys(error.campos ?? {})[0] ?? "";
    const indice = /^lineas\.(\d+)\./.exec(campo)?.[1];
    const nombre = indice === undefined ? undefined : nombres[Number(indice)];
    if (nombre && error.code === "VENTA_STOCK_INSUFICIENTE")
      return `El stock disponible de «${nombre}» no alcanza para registrar el pago.`;
    if (nombre && error.code === "VENTA_VARIANTE_INACTIVA")
      return `El producto «${nombre}» está inactivo en el sistema.`;
    return error.message;
  }
  logger.error({ err: error }, "No se pudo registrar una compra de la tienda");
  return "No se pudo registrar la compra. Es posible reintentarla.";
}

/** Estado de la compra según el de su venta. */
function estadoSegunVenta(estado: EstadoVenta): EstadoCompraTiendanube {
  if (estado === EstadoVenta.CANCELADA) return EstadoCompraTiendanube.CANCELADA;
  if (estado === EstadoVenta.PENDIENTE)
    return EstadoCompraTiendanube.PENDIENTE_PAGO;
  return EstadoCompraTiendanube.PAGADA;
}

/** Cómo terminó el procesamiento de una compra, para el resultado de la importación. */
type Procesamiento = "registrada" | "problema" | "actualizada" | "sin-cambios";

/** Copia a la fila los datos que se muestran de la compra. */
function copiarDatos(fila: CompraTiendanube, compra: CompraEnTienda): void {
  fila.numero = compra.numero.slice(0, 30);
  fila.comprador = (
    compra.comprador.razonSocial ??
    compra.comprador.nombre ??
    ""
  ).slice(0, 150);
  fila.documento = compra.comprador.documento?.slice(0, 20) ?? null;
  fila.entrega = compra.retiro
    ? EntregaCompraTiendanube.RETIRO
    : EntregaCompraTiendanube.ENVIO;
  fila.medioPago = medioDeLaCompra(compra);
  fila.medioInformado = medioInformado(compra);
  fila.total = montoACentavos(Number(compra.total));
  fila.fechaCompra = compra.fechaCreacion;
  fila.fechaActualizacionExterna = compra.fechaActualizacion;
}

/** Procesa la compra como una operación automática, sin el usuario que solicitó la importación (RNS-MOV-04). */
function procesarSinSesion(compra: CompraEnTienda): Promise<Procesamiento> {
  return contextoSesion.sinSesion(() => procesar(compra));
}

/**
 * Procesa una compra leída de Tiendanube (decisiones de implementación, `COMPRA_TIENDANUBE`). Sin venta, la registra
 * como venta pendiente; pagada, registra el pago; cancelada o anulada, cancela la venta. Cualquier falla deja la compra
 * CON_PROBLEMA con su motivo. Es idempotente: procesar dos veces la misma compra no repite nada. Una compra descartada
 * no se procesa.
 */
async function procesar(compra: CompraEnTienda): Promise<Procesamiento> {
  let fila = await em().findOne(
    CompraTiendanube,
    { idExterno: compra.id },
    { populate: ["venta"] },
  );
  const anterior = fila?.estado ?? null;
  if (!fila) {
    fila = em().create(CompraTiendanube, {
      idExterno: compra.id,
      numero: "",
      estado: EstadoCompraTiendanube.PENDIENTE_PAGO,
      comprador: "",
      entrega: EntregaCompraTiendanube.ENVIO,
      medioPago: NombreMedioPago.TRANSFERENCIA,
      total: 0,
      fechaCompra: compra.fechaCreacion,
      fechaActualizacionExterna: compra.fechaActualizacion,
    });
  }
  copiarDatos(fila, compra);
  if (fila.estado === EstadoCompraTiendanube.DESCARTADA) {
    await em().flush();
    return "sin-cambios";
  }
  // La fila se guarda antes de operar sobre la venta, que se registra en su propia transacción
  await em().flush();

  const anulada = compra.cancelada || compra.estadoPago === "ANULADA";
  let registrada = false;
  let nombres: string[] = [];
  try {
    if (!fila.venta) {
      if (anulada) {
        fila.estado = EstadoCompraTiendanube.CANCELADA;
      } else {
        const armada = await armar(compra);
        nombres = armada.nombres;
        const { venta, diferencia } = await ventasTiendaService.registrar(
          armada.alta,
        );
        fila.venta = venta;
        fila.diferencia = diferencia;
        fila.estado = EstadoCompraTiendanube.PENDIENTE_PAGO;
        registrada = true;
        await em().flush();
      }
    }
    if (fila.venta) {
      if (nombres.length === 0) {
        await em().populate(fila, ["venta.lineas", "venta.lineas.variante.producto"]);
        nombres = fila.venta.lineas
          .getItems()
          .map((linea) => linea.variante.producto.nombre);
      }
      let venta = fila.venta;
      if (anulada) {
        venta = await ventasTiendaService.cancelar(venta.id);
      } else if (compra.estadoPago === "PAGADA") {
        venta = await ventasTiendaService.registrarPago(venta.id, {
          fecha: compra.fechaPago ?? compra.fechaActualizacion,
          medioPago: medioDeLaCompra(compra),
        });
      }
      fila.estado = estadoSegunVenta(venta.estado);
    }
    fila.motivo = null;
  } catch (error) {
    fila.estado = EstadoCompraTiendanube.CON_PROBLEMA;
    fila.motivo = motivoDe(error, nombres).slice(0, 500);
  }
  if (fila.estado === EstadoCompraTiendanube.PAGADA)
    fila.fechaPago ??= compra.fechaPago ?? compra.fechaActualizacion;
  if (fila.estado === EstadoCompraTiendanube.CANCELADA)
    fila.fechaCancelacion ??= compra.fechaCancelacion ?? compra.fechaActualizacion;
  await em().flush();

  if (fila.estado === EstadoCompraTiendanube.CON_PROBLEMA)
    return anterior === EstadoCompraTiendanube.CON_PROBLEMA
      ? "sin-cambios"
      : "problema";
  if (registrada) return "registrada";
  return anterior === fila.estado ? "sin-cambios" : "actualizada";
}

/** Inicio del día de Argentina (`AAAA-MM-DD`). */
function inicioDelDia(dia: string): Date {
  return new Date(`${dia}T00:00:00-03:00`);
}

/** Si corresponde una importación automática: está activa y pasó la frecuencia desde la última. */
export function tocaImportacion(
  configuracion: SincronizacionTiendanube,
  ahora: Date,
): boolean {
  if (!configuracion.importarCompras || !configuracion.importarDesde)
    return false;
  const frecuencia =
    (configuracion.frecuenciaMinutos ?? FRECUENCIA_POR_DEFECTO) * 60 * 1000;
  const ultima = configuracion.ultimaImportacion?.getTime() ?? 0;
  return ahora.getTime() - ultima >= frecuencia - 1000;
}

let importando: Promise<ResultadoImportacion> | null = null;

async function ejecutarImportacion(
  manual: boolean,
): Promise<ResultadoImportacion> {
  const resultado: ResultadoImportacion = {
    registradas: 0,
    conProblema: 0,
    actualizadas: 0,
  };
  const configuracion = await configuracionSincronizacion();
  if (!configuracion.importarCompras || !configuracion.importarDesde) {
    if (manual) throw new ApiError(ERRORES.IMPORTACION_INACTIVA);
    return resultado;
  }
  const conexion = await tiendanubeService.conexion();
  if (conexion && !conexion.permisos.split(",").includes(PERMISO_COMPRAS)) {
    if (manual) throw new ApiError(ERRORES.SIN_PERMISO_COMPRAS);
    return resultado;
  }
  const { acceso } = await tiendanubeService.acceso();
  const inicio = inicioDelDia(configuracion.importarDesde);
  const cursor = configuracion.cursorCompras?.getTime() ?? 0;
  const desde = new Date(Math.max(inicio.getTime(), cursor - SOLAPAMIENTO_MS));

  let compras: CompraEnTienda[];
  try {
    compras = await tiendaOnline.listarCompras(acceso, desde);
  } catch (error) {
    throw errorDeTiendanube(error);
  }
  let ultima = cursor;
  for (const compra of compras) {
    ultima = Math.max(ultima, compra.fechaActualizacion.getTime());
    if (compra.fechaCreacion < inicio) continue;
    const procesamiento = await RequestContext.create(emAparte(), () =>
      procesarSinSesion(compra),
    );
    if (procesamiento === "registrada") resultado.registradas++;
    else if (procesamiento === "problema") resultado.conProblema++;
    else if (procesamiento === "actualizada") resultado.actualizadas++;
  }
  configuracion.cursorCompras = ultima > 0 ? new Date(ultima) : null;
  configuracion.ultimaImportacion = new Date();
  await em().flush();
  return resultado;
}

/** Compras de la tienda online importadas como ventas (decisiones de implementación, `COMPRA_TIENDANUBE`). */
export const comprasService = {
  /**
   * Importa las compras modificadas desde la última importación. La solicitada desde Integraciones informa por qué no
   * se realiza (importación inactiva, tienda sin el permiso); la automática, no. Nunca hay dos importaciones a la vez.
   */
  importar(opciones: { manual: boolean }): Promise<ResultadoImportacion> {
    importando ??= ejecutarImportacion(opciones.manual).finally(() => {
      importando = null;
    });
    return importando;
  },

  listar(query: CompraPaginaDto) {
    const condiciones: FilterQuery<CompraTiendanube>[] = [];
    if (query.estado) condiciones.push({ estado: query.estado });
    if (query.entrega) condiciones.push({ entrega: query.entrega });
    if (query.q) {
      const patron = `%${escaparLike(query.q.replace(/^#|^n\.?º?\s*/i, ""))}%`;
      condiciones.push({
        $or: [
          { numero: { $like: patron } },
          { comprador: { $like: `%${escaparLike(query.q)}%` } },
          { documento: { $like: patron } },
        ],
      });
    }
    return paginar(
      em(),
      CompraTiendanube,
      { ...query, q: undefined },
      {
        where: condiciones.length > 0 ? { $and: condiciones } : {},
        populate: ["venta"],
        ordenes: {
          fecha: (direccion) => ({ fechaCompra: direccion, id: direccion }),
          total: (direccion) => ({ total: direccion }),
        },
      },
    );
  },

  /** Compra de la tienda que registró la venta, o `null` si la venta no ingresó desde la tienda. */
  porVenta(ventaId: number): Promise<CompraTiendanube | null> {
    return em().findOne(CompraTiendanube, { venta: ventaId });
  },

  async conteos(): Promise<ConteosCompras> {
    const contar = (estado?: EstadoCompraTiendanube) =>
      em().count(CompraTiendanube, estado ? { estado } : {});
    const [todas, pendientes, pagadas, conProblema, canceladas, descartadas] =
      await Promise.all([
        contar(),
        contar(EstadoCompraTiendanube.PENDIENTE_PAGO),
        contar(EstadoCompraTiendanube.PAGADA),
        contar(EstadoCompraTiendanube.CON_PROBLEMA),
        contar(EstadoCompraTiendanube.CANCELADA),
        contar(EstadoCompraTiendanube.DESCARTADA),
      ]);
    return { todas, pendientes, pagadas, conProblema, canceladas, descartadas };
  },

  /** Compra con problema, o 409 si no tiene uno pendiente. */
  async conProblema(id: number): Promise<CompraTiendanube> {
    const fila = await em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"] },
    );
    if (fila.estado !== EstadoCompraTiendanube.CON_PROBLEMA)
      throw new ApiError(ERRORES.COMPRA_SIN_PROBLEMA);
    return fila;
  },

  /** Lee de nuevo la compra en Tiendanube y la procesa, una vez resuelto su motivo. */
  async reintentar(id: number): Promise<CompraTiendanube> {
    const fila = await this.conProblema(id);
    const { acceso } = await tiendanubeService.acceso();
    let compra: CompraEnTienda | null;
    try {
      compra = await tiendaOnline.obtenerCompra(acceso, fila.idExterno);
    } catch (error) {
      throw errorDeTiendanube(error);
    }
    if (!compra) throw new ApiError(ERRORES.COMPRA_INEXISTENTE);
    await procesarSinSesion(compra);
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },

  /**
   * Descarta una compra con problema: no se registra como venta y su venta pendiente se cancela. La compra se conserva
   * en Tiendanube, donde debe cancelarse y reintegrarse el pago. Acción irreversible.
   */
  async descartar(id: number): Promise<CompraTiendanube> {
    const fila = await this.conProblema(id);
    if (fila.venta && fila.venta.estado === EstadoVenta.PENDIENTE) {
      await ventasTiendaService.cancelar(fila.venta.id);
    }
    const usuarioId = contextoSesion.usuarioId();
    const usuario = usuarioId ? await em().findOne(Usuario, usuarioId) : null;
    fila.estado = EstadoCompraTiendanube.DESCARTADA;
    fila.descartadaPor = usuario?.nombreUsuario ?? null;
    await em().flush();
    return em().findOneOrFail(
      CompraTiendanube,
      { id },
      { populate: ["venta"], refresh: true },
    );
  },
};
