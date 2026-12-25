/**
 * Datos de la tienda que el asistente puede contarle a los clientes.
 * EDITA ESTE ARCHIVO para completar o corregir la información.
 * Lo que diga "(sin dato)" el asistente responderá que no lo sabe y ofrecerá WhatsApp.
 */
export const STORE_INFO = {
  nombre: 'Phalafito',
  ciudad: '(sin dato)',
  direccion: '(sin dato)',
  telefonos: ['(sin dato)'],
  queVendemos:
    'Soluciones integrales renovables: energía solar (paneles, inversores, reguladores, baterías, reflectores y lámparas solares), ' +
    'material eléctrico (cables, breakers, tomas, interruptores, tubería), iluminación LED y componentes electrónicos.',
  horario: '(sin dato)',
  envios: '(sin dato)',
  formasDePago: '(sin dato)',
  instalacion: '(sin dato)',
  garantias: 'Depende de cada producto; cuando el producto la tiene, aparece en su ficha.',
};

export function storeInfoText(): string {
  const i = STORE_INFO;
  return [
    `Nombre: ${i.nombre}`,
    `Ciudad: ${i.ciudad}`,
    `Dirección: ${i.direccion}`,
    `Teléfonos / WhatsApp: ${i.telefonos.join(' y ')}`,
    `Qué vendemos: ${i.queVendemos}`,
    `Horario de atención: ${i.horario}`,
    `Envíos: ${i.envios}`,
    `Formas de pago: ${i.formasDePago}`,
    `Instalación: ${i.instalacion}`,
    `Garantías: ${i.garantias}`,
  ].join('\n');
}
