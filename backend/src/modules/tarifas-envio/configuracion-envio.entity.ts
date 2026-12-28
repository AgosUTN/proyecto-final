import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';

/**
 * Configuración de los envíos (decisiones de implementación, TARIFA_ENVIO). Registro único que no figura en el modelo
 * de dominio, como los datos fiscales: se crea vacío al arrancar y se edita con las tarifas.
 */
@Entity()
export class ConfiguracionEnvio extends BaseEntity {
  /**
   * Total de la venta sin el envío, en centavos, desde el cual el envío se propone sin costo (RNS-VENTA-15). Sin valor,
   * no hay envío gratuito.
   */
  @Property({ type: MontoType, nullable: true })
  montoMinimoEnvioGratis?: number | null;
}
