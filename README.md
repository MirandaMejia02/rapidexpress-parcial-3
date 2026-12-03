# RapidExpress · Parcial 3 de Programación de Base de Datos

**Estudiante:** Miranda Mejia, Miguel De Jesus.

Aplicación local con Express, el driver de MongoDB y una interfaz en HTML, CSS y JavaScript. La interfaz permite operar los tres registros y ejecutar las cinco búsquedas desde el navegador.

## Arranque

Necesitas Node.js 22 o posterior y una instancia de MongoDB con los datos del parcial. Desde esta carpeta, en PowerShell:

```powershell
Copy-Item .env.example .env
npm.cmd ci
npm.cmd start
```

Si ya existe un `.env`, utiliza ese archivo y omite el primer comando. Abre `http://127.0.0.1:3000`. Para verificar la conexión y los datos, visita `/api/salud` y revisa que la sección **Envíos** muestre registros.

## Conectar a Atlas

Escribe en `.env` la cadena de conexión de Atlas en `MONGODB_URI` y el nombre exacto de tu base en `MONGODB_DB`. No pegues la contraseña en el chat ni entregues tu `.env` en el ZIP. Para los CRUD, la cuenta de MongoDB necesita permiso de lectura y escritura en esa base. La IP de salida del equipo o de la VM debe estar autorizada en Atlas. Reinicia la API si cambias variables.

El esquema verificado en local usa la base `SistemaEnviosNoSQL`, identificadores de texto y las colecciones `clientes`, `envios`, `repartidores`, `rutas` y `pagos`. Los datos deben existir ya en la instancia elegida. La aplicación no importa ni reinicia colecciones.

## CRUD

Cada recurso tiene listado, consulta por ID, alta, actualización y eliminación.

- `/api/clientes`
- `/api/envios`
- `/api/repartidores`

Usa `GET` y `POST` en la colección y `GET`, `PATCH` y `DELETE` en `/api/<colección>/<id>`. Para demostrar el borrado, crea y elimina un registro temporal. Los registros con referencias se protegen para conservar los vínculos existentes.

## Búsquedas

1. `GET /api/busquedas/envios?estado=pendiente&departamento=San%20Miguel&costoMin=10&costoMax=60`. Al omitir el estado, muestra pendientes y en ruta.
2. `GET /api/busquedas/repartidores?disponible=true&zona=San%20Miguel`. El modelo usa `activo` como disponibilidad y el departamento de cada ruta como zona asignada.
3. `GET /api/busquedas/pagos?estado=pendiente&montoMin=10&metodo=efectivo`. Por defecto, muestra pagos pendientes o fallidos. Puedes indicar `montoMax`.
4. `GET /api/busquedas/clientes-frecuentes?minEnvios=2&minCosto=20&limite=10`. Ordena por cantidad de envíos y luego por costo acumulado.
5. `GET /api/busquedas/repartidores-destacados?minEntregas=2&limite=10`. Solo cuenta envíos con estado `entregado`.

## Despliegue en la VM con Docker

El puerto asignado para el Parcial 3 es **9043**. Dentro del contenedor, la aplicación escucha en el puerto 3000. El contenedor se llama `u20220148`, según el código estudiantil indicado.

1. Usa las credenciales de administrador que entregó el docente para crear tu usuario personal con permisos `sudo`. Reingresa por SSH con ese usuario. Comprueba que Docker y Compose estén disponibles y que tu puerto esté permitido según la configuración de la VM.
2. Copia el proyecto a tu carpeta. Ejecuta `cp .env.docker.example .env.docker` y completa `MONGODB_URI` y `MONGODB_DB`. El código estudiantil ya está configurado en la plantilla. Atlas debe permitir el acceso desde la IP de salida de la VM. Mantén `.env.docker` fuera del repositorio.
3. Construye y arranca tu aplicación:

   ```bash
   docker compose --env-file .env.docker up -d --build --wait
   docker compose --env-file .env.docker ps
   curl -fsS http://127.0.0.1:9043/api/salud
   ```

   Comprueba que Compose muestre el nombre del contenedor con tu código estudiantil. Para diagnosticar el arranque, ejecuta `docker compose --env-file .env.docker logs --tail 60 app`.

4. Para probar desde tu PC por SSH, deja `BIND_ADDRESS=127.0.0.1`, ejecuta `ssh -L 9043:127.0.0.1:9043 usuario@VM` y abre `http://127.0.0.1:9043`. Si el docente requiere acceso directo, configura `BIND_ADDRESS` y el acceso al puerto según las reglas del curso. La API no incluye inicio de sesión.
5. Revisa las cinco búsquedas y demuestra un CRUD con un registro temporal.
6. Anota tu usuario personal en tu fila de la hoja de puertos y entrega el enlace del repositorio en el espacio del parcial.
