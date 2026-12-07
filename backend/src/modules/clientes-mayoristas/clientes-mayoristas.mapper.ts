import { centavosAMonto } from '../../shared/dinero';
import { mapearDireccion } from '../../shared/direccion';
import type { ClienteMayorista } from './cliente-mayorista.entity';
import type { ClienteMayoristaDetalleDto, ClienteMayoristaFilaDto } from './clientes-mayoristas.dto';

export const ClienteMayoristaMapper = {
  fila: (c: ClienteMayorista): ClienteMayoristaFilaDto => ({
    id: c.id,
    razonSocial: c.razonSocial,
    cuit: c.cuit,
    limiteCredito: centavosAMonto(c.limiteCredito),
    plazoPagoDefault: c.plazoPagoDefault,
    localidadEntrega: c.direccionEntrega.localidad,
    provinciaEntrega: c.direccionEntrega.provincia,
    activo: c.activo,
  }),
  /** Requiere el usuario cargado (`populate: ['usuario']`). */
  detalle: (c: ClienteMayorista): ClienteMayoristaDetalleDto => ({
    ...ClienteMayoristaMapper.fila(c),
    condicionIva: c.condicionIva ?? null,
    emailFacturacion: c.emailFacturacion,
    telefono: c.telefono,
    direccionFiscal: mapearDireccion(c.direccionFiscal),
    direccionEntrega: mapearDireccion(c.direccionEntrega),
    usuario: c.usuario ? { id: c.usuario.id, nombreUsuario: c.usuario.nombreUsuario } : null,
  }),
};
