import { randomUUID } from 'node:crypto';
import { Router } from 'express';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const envioEstados = ['pendiente', 'en ruta', 'entregado', 'devuelto'];
const revisionEstados = ['pendiente', 'fallido'];
const pagoMetodos = ['efectivo', 'tarjeta', 'transferencia'];

function bad(message) { throw new ApiError(400, message); }

function text(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) {
    bad(`${label} debe contener entre 1 y 120 caracteres.`);
  }
  return value.trim();
}

function number(value, label, min = 0, max = Number.MAX_SAFE_INTEGER, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isInteger(value))) {
    bad(`${label} debe ser un número ${integer ? 'entero ' : ''}entre ${min} y ${max}.`);
  }
  return value;
}

function oneOf(value, choices, label) {
  if (!choices.includes(value)) bad(`${label} admite ${choices.join(', ')}.`);
  return value;
}

function boolean(value, label) {
  if (typeof value !== 'boolean') bad(`${label} debe ser verdadero o falso.`);
  return value;
}

function date(value, label) {
  const input = text(value, label);
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const parsed = new Date(input);
  if (!iso.test(input) || !Number.isFinite(parsed.getTime()) || parsed.toISOString() !== input) {
    bad(`${label} debe ser una fecha ISO UTC válida.`);
  }
  return parsed;
}

function readFields(body, rules, { partial = false, optional = [] } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad('Envía un objeto JSON.');
  const fields = Object.keys(body);
  if (!fields.length) bad('Envía al menos un campo.');
  for (const key of fields) {
    if (!Object.hasOwn(rules, key)) bad(`Campo no admitido: ${key}.`);
  }
  if (!partial) {
    for (const key of Object.keys(rules)) {
      if (!Object.hasOwn(body, key) && !optional.includes(key)) bad(`Falta el campo ${key}.`);
    }
  }
  return Object.fromEntries(fields.map((key) => [key, rules[key](body[key], key)]));
}

const resources = {
  clientes: {
    prefix: 'C',
    rules: { nombre: text, telefono: text, departamento: text },
    references: [['envios', 'clienteId'], ['pagos', 'clienteId']]
  },
  repartidores: {
    prefix: 'R',
    rules: { nombre: text, activo: boolean },
    references: [['envios', 'repartidorId'], ['rutas', 'repartidorId']]
  },
  envios: {
    prefix: 'E',
    rules: {
      codigoRastreo: text, clienteId: text, repartidorId: text, rutaId: text,
      estado: (v, key) => oneOf(v, envioEstados, key),
      costo: number,
      paquete: (v) => readFields(v, { pesoKg: (weight, key) => number(weight, key, 0.001) }),
      destino: (v) => readFields(v, { departamento: text, municipio: text }),
      fechaEnvio: date,
      fechaEntrega: (v, key) => v === null ? null : date(v, key)
    },
    optional: ['fechaEntrega'],
    references: [['pagos', 'envioId']]
  }
};

async function checkShipment(db, data, before = {}) {
  const shipment = { ...before, ...data };
  const links = [['clientes', 'clienteId'], ['repartidores', 'repartidorId'], ['rutas', 'rutaId']];
  for (const [collection, field] of links) {
    if (!Object.hasOwn(data, field)) continue;
    if (!await db.collection(collection).findOne({ _id: shipment[field] }, { projection: { _id: 1 } })) {
      bad(`${field} no existe en ${collection}.`);
    }
  }
  if (shipment.fechaEntrega && shipment.fechaEntrega < shipment.fechaEnvio) {
    bad('La fecha de entrega no puede ser anterior a la del envío.');
  }
}

function crud(router, db, name, spec) {
  const collection = db.collection(name);
  const base = `/${name}`;
  router.get(base, async (_req, res) => {
    res.json(await collection.find().sort({ _id: 1 }).limit(200).toArray());
  });
  router.get(`${base}/:id`, async (req, res) => {
    const found = await collection.findOne({ _id: req.params.id });
    if (!found) throw new ApiError(404, 'Registro no encontrado.');
    res.json(found);
  });
  router.post(base, async (req, res) => {
    const fields = readFields(req.body, spec.rules, { optional: spec.optional });
    if (name === 'envios') {
      fields.fechaEntrega ??= null;
      await checkShipment(db, fields);
    }
    const row = { _id: `${spec.prefix}-${randomUUID()}`, ...fields };
    await collection.insertOne(row);
    res.location(`/api${base}/${encodeURIComponent(row._id)}`).status(201).json(row);
  });
  router.patch(`${base}/:id`, async (req, res) => {
    const _id = req.params.id;
    const fields = readFields(req.body, spec.rules, { partial: true });
    if (name === 'envios') {
      const before = await collection.findOne({ _id });
      if (!before) throw new ApiError(404, 'Registro no encontrado.');
      await checkShipment(db, fields, before);
    }
    const updated = await collection.findOneAndUpdate({ _id }, { $set: fields }, { returnDocument: 'after' });
    if (!updated) throw new ApiError(404, 'Registro no encontrado.');
    res.json(updated);
  });
  router.delete(`${base}/:id`, async (req, res) => {
    const _id = req.params.id;
    for (const [related, field] of spec.references) {
      if (await db.collection(related).findOne({ [field]: _id }, { projection: { _id: 1 } })) {
        throw new ApiError(409, `El registro está vinculado a ${related}.`);
      }
    }
    const { deletedCount } = await collection.deleteOne({ _id });
    if (!deletedCount) throw new ApiError(404, 'Registro no encontrado.');
    res.status(204).end();
  });
}

function queryText(query, key) {
  return query[key] === undefined ? undefined : text(query[key], key);
}

function queryNumber(query, key, { min = 0, max, integer = false, fallback } = {}) {
  const raw = queryText(query, key);
  if (raw === undefined) return fallback;
  if (!/^\d+(\.\d+)?$/.test(raw)) bad(`${key} debe ser un número no negativo.`);
  return number(Number(raw), key, min, max, integer);
}

function range(query, lowKey, highKey) {
  const low = queryNumber(query, lowKey);
  const high = queryNumber(query, highKey);
  if (low !== undefined && high !== undefined && low > high) bad(`${lowKey} no puede superar a ${highKey}.`);
  return {
    ...(low === undefined ? {} : { $gte: low }),
    ...(high === undefined ? {} : { $lte: high })
  };
}

function addRange(filter, field, bounds) {
  if (Object.keys(bounds).length) filter[field] = bounds;
}

export function createApi(db) {
  const router = Router();
  const envios = db.collection('envios');
  router.get('/salud', async (_req, res) => {
    await db.command({ ping: 1 });
    res.json({ estado: 'ok', base: db.databaseName });
  });
  router.get('/opciones', async (_req, res) => {
    const rutas = db.collection('rutas');
    const [destinos, zonas, routes] = await Promise.all([
      envios.distinct('destino.departamento'),
      rutas.distinct('departamento'),
      rutas.find({}, { projection: { nombre: 1, departamento: 1 } }).sort({ nombre: 1 }).limit(200).toArray()
    ]);
    res.json({ departamentos: [...new Set([...destinos, ...zonas])].sort(), zonas: zonas.sort(), rutas: routes });
  });

  router.get('/busquedas/envios', async ({ query }, res) => {
    const states = envioEstados.slice(0, 2);
    const state = queryText(query, 'estado');
    const department = queryText(query, 'departamento');
    const filter = { estado: state === undefined ? { $in: states } : oneOf(state, states, 'estado') };
    if (department) filter['destino.departamento'] = department;
    addRange(filter, 'costo', range(query, 'costoMin', 'costoMax'));
    res.json(await envios.find(filter).sort({ fechaEnvio: -1, _id: 1 }).limit(200).toArray());
  });

  router.get('/busquedas/repartidores', async ({ query }, res) => {
    const available = queryText(query, 'disponible') ?? 'true';
    const active = oneOf(available, ['true', 'false'], 'disponible') === 'true';
    const zone = queryText(query, 'zona');
    const pipeline = [
      { $match: { activo: active } },
      { $lookup: { from: 'rutas', localField: '_id', foreignField: 'repartidorId', as: 'rutas' } },
      { $project: { nombre: 1, disponible: '$activo', zonas: { $setUnion: ['$rutas.departamento', []] } } }
    ];
    if (zone) pipeline.push({ $match: { zonas: zone } });
    pipeline.push({ $sort: { nombre: 1, _id: 1 } }, { $limit: 200 });
    res.json(await db.collection('repartidores').aggregate(pipeline).toArray());
  });

  router.get('/busquedas/pagos', async ({ query }, res) => {
    const state = queryText(query, 'estado');
    const method = queryText(query, 'metodo');
    const filter = {
      estado: state === undefined ? { $in: revisionEstados } : oneOf(state, revisionEstados, 'estado')
    };
    if (method) filter.metodo = oneOf(method, pagoMetodos, 'metodo');
    addRange(filter, 'monto', range(query, 'montoMin', 'montoMax'));
    res.json(await db.collection('pagos').find(filter).sort({ monto: -1, _id: 1 }).limit(200).toArray());
  });

  router.get('/busquedas/clientes-frecuentes', async ({ query }, res) => {
    const minimum = queryNumber(query, 'minEnvios', { integer: true, fallback: 1 });
    const cost = queryNumber(query, 'minCosto', { fallback: 0 });
    const limit = queryNumber(query, 'limite', { min: 1, max: 100, integer: true, fallback: 10 });
    res.json(await envios.aggregate([
      { $group: { _id: '$clienteId', cantidadEnvios: { $sum: 1 }, costoAcumulado: { $sum: '$costo' } } },
      { $match: { cantidadEnvios: { $gte: minimum }, costoAcumulado: { $gte: cost } } },
      { $lookup: { from: 'clientes', localField: '_id', foreignField: '_id', as: 'cliente' } },
      { $project: { nombre: { $ifNull: [{ $first: '$cliente.nombre' }, 'Cliente sin ficha'] }, cantidadEnvios: 1, costoAcumulado: 1 } },
      { $sort: { cantidadEnvios: -1, costoAcumulado: -1, _id: 1 } },
      { $limit: limit }
    ]).toArray());
  });

  router.get('/busquedas/repartidores-destacados', async ({ query }, res) => {
    const minimum = queryNumber(query, 'minEntregas', { min: 1, integer: true, fallback: 2 });
    const limit = queryNumber(query, 'limite', { min: 1, max: 100, integer: true, fallback: 10 });
    res.json(await envios.aggregate([
      { $match: { estado: 'entregado' } },
      { $group: { _id: '$repartidorId', cantidadEntregadas: { $sum: 1 } } },
      { $match: { cantidadEntregadas: { $gte: minimum } } },
      { $lookup: { from: 'repartidores', localField: '_id', foreignField: '_id', as: 'repartidor' } },
      { $project: { nombre: { $ifNull: [{ $first: '$repartidor.nombre' }, 'Repartidor sin ficha'] }, cantidadEntregadas: 1 } },
      { $sort: { cantidadEntregadas: -1, _id: 1 } },
      { $limit: limit }
    ]).toArray());
  });

  for (const [name, spec] of Object.entries(resources)) crud(router, db, name, spec);
  router.use((_req, res) => res.status(404).json({ error: 'Ruta de API no encontrada.' }));
  return router;
}
