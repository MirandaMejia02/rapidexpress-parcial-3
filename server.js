import express from 'express';
import { MongoClient } from 'mongodb';
import { fileURLToPath } from 'node:url';
import { createApi, ApiError } from './src/api.js';

const { MONGODB_URI, MONGODB_DB, HOST = '127.0.0.1', PORT = '3000' } = process.env;
const port = Number(PORT);
if (!MONGODB_URI || !MONGODB_DB || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Configura MONGODB_URI, MONGODB_DB y un PORT válido en .env.');
  process.exit(1);
}

const requiredCollections = ['clientes', 'envios', 'repartidores', 'rutas', 'pagos'];
let client;
let database;
try {
  client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  database = client.db(MONGODB_DB);
  await client.connect();
  const available = await database.listCollections({}, { nameOnly: true }).toArray();
  const missing = requiredCollections.filter((name) => !available.some((item) => item.name === name));
  if (missing.length) throw new ApiError(400, `Faltan colecciones en ${MONGODB_DB}: ${missing.join(', ')}.`);
} catch (error) {
  console.error(error instanceof ApiError
    ? error.message
    : `No se pudo preparar MongoDB (${error.name}). Revisa la configuración de .env.`);
  await client?.close();
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use('/api', createApi(database));
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) return res.status(error.status).json({ error: error.message });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'La solicitud es demasiado grande.' });
  if (error.code === 11000) return res.status(409).json({ error: 'El registro ya existe.' });
  console.error(error.name);
  res.status(500).json({ error: 'Ocurrió un error al procesar la solicitud.' });
});

const server = app.listen(port, HOST, () => {
  console.log(`RapidExpress disponible en http://${HOST}:${port} (base: ${MONGODB_DB})`);
});
server.on('error', async (error) => {
  console.error(`No se pudo iniciar el servidor HTTP (${error.code || error.name}).`);
  await client.close();
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => { await client.close(); }));
}
