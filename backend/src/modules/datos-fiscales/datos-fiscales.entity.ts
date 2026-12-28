import { DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { CondicionIva } from '../../shared/condicion-iva';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';

/**
 * Datos fiscales del negocio que usan las ventas y los comprobantes (decisiones de implementación, DATOS_FISCALES).
 * Es un registro único, creado al arrancar; solo se edita.
 */
@Entity()
export class DatosFiscales extends BaseEntity {
  /** Once dígitos, sin guiones. Es el CUIT emisor de los comprobantes (RNS-CMP-05). Vacío hasta que se informa. */
  @Property({ type: 'string', length: 11, nullable: true })
  cuit?: string | null;

  /** Vacía hasta que se informa. */
  @Property({ type: 'string', length: 150, nullable: true })
  razonSocial?: string | null;

  /** Domicilio comercial del negocio, como figura en las facturas y sus notas. */
  @Property({ type: 'string', length: 150, nullable: true })
  domicilioComercial?: string | null;

  /** Número de inscripción en Ingresos Brutos o la condición de no contribuyente. */
  @Property({ type: 'string', length: 30, nullable: true })
  ingresosBrutos?: string | null;

  /** Fecha sin hora, como `1996-03-01`. */
  @Property({ type: 'date', nullable: true })
  inicioActividades?: string | null;

  /** RESPONSABLE_INSCRIPTO, MONOTRIBUTISTA o EXENTO. Define la letra de las facturas. */
  @Enum({ items: () => CondicionIva })
  condicionIva!: CondicionIva;

  /** Punto de venta de los comprobantes que emite el sistema (RNS-CMP-07). */
  @Property({ type: 'integer' })
  puntoVenta!: number;

  /** Porcentaje de IVA de las ventas. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  alicuotaIvaGeneral!: number;

  /** Si los precios de venta ya contienen el IVA (decisiones de implementación, VENTA). */
  @Property({ type: 'boolean' })
  preciosIncluyenIva!: boolean;

  /** Importe, en centavos, hasta el cual una venta sin datos del receptor lleva solo ticket. Sin valor, no hay umbral. */
  @Property({ type: MontoType, nullable: true })
  montoMaximoTicket?: number | null;

  /** Importe, en centavos, desde el cual ARCA exige identificar al consumidor final. */
  @Property({ type: MontoType })
  montoIdentificacionConsumidorFinal!: number;
}
