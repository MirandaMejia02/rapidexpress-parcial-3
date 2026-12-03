const choices = (...values) => values.map((value) => [value, value]);
const active = [['true', 'Activo'], ['false', 'Inactivo']];
const shippingStates = choices('pendiente', 'en ruta', 'entregado', 'devuelto');
const id = ['_id', 'ID'];
const name = ['nombre', 'Nombre'];
const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const currency = (value) => typeof value === 'number' ? money.format(value) : null;
const shipmentColumns = [
  ['codigoRastreo', 'Rastreo'], ['estado', 'Estado'], ['destino.departamento', 'Departamento'],
  ['destino.municipio', 'Municipio'], ['costo', 'Costo', currency],
  ['clienteId', 'Cliente'], ['repartidorId', 'Repartidor']
];
const range = (key, label) => [
  [`${key}Min`, `${label} mínimo`, 'number'],
  [`${key}Max`, `${label} máximo`, 'number']
];

export const groups = [
  ['Registros', ['envios', 'clientes', 'repartidores']],
  ['Búsquedas', ['estados', 'zonas', 'pagos', 'frecuentes', 'destacados']]
];

export const views = {
  envios: {
    title: 'Envíos', singular: 'envío', api: '/envios', description: 'Consulta, registra y actualiza envíos.',
    columns: [id, ...shipmentColumns],
    fields: [
      ['codigoRastreo', 'Código de rastreo', 'text'], ['clienteId', 'Cliente', 'select', 'clientes'],
      ['repartidorId', 'Repartidor', 'select', 'repartidores'], ['rutaId', 'Ruta', 'select', 'rutas'],
      ['estado', 'Estado', 'select', shippingStates], ['costo', 'Costo (USD)', 'number'],
      ['paquete.pesoKg', 'Peso (kg)', 'number'], ['destino.departamento', 'Departamento', 'list', 'departamentos'],
      ['destino.municipio', 'Municipio', 'text'], ['fechaEnvio', 'Fecha de envío', 'datetime-local'],
      ['fechaEntrega', 'Fecha de entrega', 'datetime-local', null, true]
    ]
  },
  clientes: {
    title: 'Clientes', singular: 'cliente', api: '/clientes', description: 'Administra los clientes del servicio.',
    columns: [id, name, ['telefono', 'Teléfono'], ['departamento', 'Departamento']],
    fields: [['nombre', 'Nombre', 'text'], ['telefono', 'Teléfono', 'tel'],
      ['departamento', 'Departamento', 'list', 'departamentos']]
  },
  repartidores: {
    title: 'Repartidores', singular: 'repartidor', api: '/repartidores',
    description: 'Administra los repartidores y actualiza su estado.',
    columns: [id, name, ['activo', 'Estado', (value) => value ? 'Activo' : 'Inactivo']],
    fields: [['nombre', 'Nombre', 'text'], ['activo', 'Estado', 'select', active]]
  },
  estados: {
    title: 'Envíos pendientes o en ruta', api: '/busquedas/envios', nav: 'Envíos en curso',
    description: 'Filtra por estado, departamento de destino y rango de costo.',
    columns: shipmentColumns,
    filters: [['estado', 'Estado', 'select', shippingStates.slice(0, 2)],
      ['departamento', 'Departamento', 'select', 'departamentos'], ...range('costo', 'Costo')]
  },
  zonas: {
    title: 'Repartidores por zona', api: '/busquedas/repartidores', nav: 'Disponibilidad por zona',
    description: 'Consulta la disponibilidad y las zonas asignadas por ruta.',
    columns: [id, name, ['disponible', 'Disponibilidad', (value) => value ? 'Disponible' : 'No disponible'],
      ['zonas', 'Zonas asignadas', (value) => value?.join(', ') || 'Sin zona']],
    filters: [['disponible', 'Disponibilidad', 'select', [['true', 'Disponible'], ['false', 'No disponible']]],
      ['zona', 'Zona', 'select', 'zonas']]
  },
  pagos: {
    title: 'Pagos para revisión', api: '/busquedas/pagos',
    description: 'Consulta pagos pendientes o fallidos por monto y método de pago.',
    columns: [id, ['envioId', 'Envío'], ['clienteId', 'Cliente'], ['estado', 'Estado'],
      ['metodo', 'Método de pago'], ['monto', 'Monto', currency]],
    filters: [['estado', 'Estado', 'select', choices('pendiente', 'fallido')],
      ['metodo', 'Método de pago', 'select', choices('efectivo', 'tarjeta', 'transferencia')], ...range('monto', 'Monto')]
  },
  frecuentes: {
    title: 'Clientes con más envíos', api: '/busquedas/clientes-frecuentes',
    description: 'Compara el total de envíos y el costo acumulado por cliente.',
    columns: [id, name, ['cantidadEnvios', 'Envíos'], ['costoAcumulado', 'Costo acumulado', currency]],
    filters: [['minEnvios', 'Mínimo de envíos', 'integer'], ['minCosto', 'Costo acumulado mínimo', 'number'],
      ['limite', 'Máximo de resultados', 'integer']]
  },
  destacados: {
    title: 'Repartidores con más entregas', api: '/busquedas/repartidores-destacados', nav: 'Volumen de entregas',
    description: 'Compara cuántos envíos entregó cada repartidor. El mínimo inicial es 2.',
    columns: [id, name, ['cantidadEntregadas', 'Envíos entregados']],
    filters: [['minEntregas', 'Mínimo de entregas', 'integer'], ['limite', 'Máximo de resultados', 'integer']]
  }
};
