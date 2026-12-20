# Nexo CRM

Nexo CRM es una aplicación web para organizar contactos, conversaciones y oportunidades comerciales en un solo lugar. La Fase 01 es una versión demostrativa que se ejecuta en el navegador, sin servidor ni cuentas de usuario.

## Qué es Nexo CRM y qué problema resuelve

En el trabajo diario de ventas y seguimiento, la información de clientes suele quedar dispersa en chats, hojas de cálculo, notas y correos. Eso provoca que se pierdan seguimientos, que no se sepa en qué etapa va cada prospecto y que sea difícil saber cuánto valor comercial está en negociación.

Nexo CRM centraliza ese proceso en tres módulos:

- **Contactos:** concentra los datos de cada persona u organización (nombre, correo, teléfono, empresa, origen, etiquetas y notas).
- **Conversaciones:** registra las interacciones con cada contacto, su canal (por ejemplo, WhatsApp, teléfono o correo), estado y prioridad.
- **Oportunidades (Pipeline):** da seguimiento a cada venta potencial en un tablero Kanban con cinco etapas: Nuevo prospecto, Contactado, En negociación, Ganado y Perdido. Cada tarjeta muestra el contacto asociado, el valor estimado en MXN y permite cambiar de etapa o editar los datos.

## Tecnologías

- **React 19** para construir la interfaz.
- **TypeScript** para definir tipos claros y detectar errores antes de ejecutar.
- **Vite** como herramienta de desarrollo y compilación; ofrece recarga rápida al guardar cambios.
- **CSS** para los estilos, con tokens globales (colores, radios y sombras) reutilizados por los módulos.
- **LocalStorage** del navegador para guardar los datos de la demo en esta misma computadora.
- **Oxlint** para revisar el código.

## Estructura de carpetas

```text
src/
  types.ts              Definición de tipos y constantes del CRM
  data/                 Datos de demostración iniciales (semilla)
  services/             Acceso y persistencia de datos (por ejemplo, LocalStorage)
  context/              Estado global de la aplicación (CrmContext)
  modules/
    contacts/           Módulo de Contactos
    conversations/      Módulo de Conversaciones
    opportunities/      Módulo de Oportunidades (Pipeline)
  App.tsx               Componente principal y navegación
  main.tsx              Punto de entrada de la aplicación
  index.css             Estilos y tokens globales
```

## Cómo iniciar

1. Abre una terminal en la carpeta del proyecto.
2. Instala las dependencias (solo la primera vez):

   ```bash
   npm install
   ```

3. Inicia el entorno de desarrollo:

   ```bash
   npm run dev
   ```

4. Abre la URL que muestra Vite en la terminal. Típicamente es `http://localhost:5173`, pero el puerto puede variar si el 5173 ya está en uso; en ese caso Vite muestra la dirección correcta en la terminal (por ejemplo, `http://localhost:5174`).

Para detener el servidor de desarrollo, presiona `Ctrl + C` en la terminal.

## Cómo se conserva la información

- Los datos se guardan en el **LocalStorage** del navegador, bajo la clave **`nexo-crm-data-v1`**.
- Los **datos demo se cargan únicamente la primera vez** que abres la aplicación. Después, los datos que agregues, edites o muevas se conservan en ese navegador.
- Como los datos viven en este navegador, no se sincronizan con otros dispositivos ni con otros navegadores.

### Cómo reiniciar la demo

Si quieres volver a los datos demo iniciales:

1. Abre la aplicación y presiona `F12` para abrir las herramientas del desarrollador (DevTools).
2. Ve a la pestaña **Application > Local Storage** y selecciona la dirección del proyecto (por ejemplo, `http://localhost:5173`).
3. Elimina la clave **`nexo-crm-data-v1`** (puedes dar clic derecho sobre ella y elegir *Delete*, o seleccionarla y presionar `Supr`).
4. Recarga la página: la aplicación detectará que no hay datos guardados y volverá a cargar la demo inicial.

## Cómo comprobar que funciona

Revisa manualmente lo siguiente:

- [ ] `npm install` termina sin errores y `npm run dev` inicia el servidor.
- [ ] La página abre en la URL que muestra Vite (`http://localhost:5173` salvo que el puerto varíe).
- [ ] Se ven los datos demo de Contactos, Conversaciones y Oportunidades.
- [ ] En **Contactos** puedes crear un contacto con nombre y correo, y verlo en la lista.
- [ ] En **Conversaciones** puedes registrar una conversación y agregarle mensajes.
- [ ] En **Oportunidades (Pipeline)** el botón «Nueva oportunidad» abre el formulario; al completarlo (nombre, contacto y valor estimado), la tarjeta aparece en la columna de la etapa elegida.
- [ ] Al cambiar la etapa desde el selector de una tarjeta, la oportunidad se mueve de columna y aparece un aviso de confirmación.
- [ ] Al editar una tarjeta y guardar, los cambios se reflejan.
- [ ] Los totales de la parte superior del Pipeline (activas y valor en activas) se actualizan con los cambios.
- [ ] Al recargar la página, los datos creados permanecen (están guardados en LocalStorage).
- [ ] Al borrar la clave `nexo-crm-data-v1` desde DevTools > Application > Local Storage y recargar, vuelve la demo inicial.

## Limitaciones de la Fase 01

Esta fase es una demostración local, por lo que tiene límites importantes:

- **Sin APIs reales:** no se conecta con WhatsApp, Telegram, correo ni ningún servicio externo.
- **Sin autenticación:** no hay registro ni inicio de sesión; cualquiera que abra el proyecto en esta computadora ve los datos.
- **Sin backend:** no existe un servidor propio ni base de datos central.
- **Datos solo en este navegador:** la información permanece en el LocalStorage de esta computadora y este navegador; si borras los datos del sitio o usas otro navegador, la demo vuelve a empezar.
- **Datos demo de ejemplo:** los registros iniciales son ficticios y sirven solo para mostrar el funcionamiento.

## Roadmap

Las siguientes fases previstas son:

- **Backend con Supabase:** base de datos real, guardado en la nube y sincronización entre dispositivos.
- **Integraciones de mensajería:** conexión con WhatsApp, Telegram y otros canales para registrar conversaciones reales.
- **Automatizaciones con n8n:** flujos automáticos de seguimiento, recordatorios y actualización de estados.
- **Agentes de IA:** apoyo para redactar respuestas, resumir conversaciones y priorizar prospectos.
- **Autenticación de usuarios:** cuentas por persona o por equipo, con permisos.
- **Despliegue (deploy):** publicar la aplicación en internet para acceder desde cualquier lugar.
