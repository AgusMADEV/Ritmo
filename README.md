# Ritmo

Cronómetro de entrenamiento por intervalos, configurable. Defines tus ejercicios, cuánto dura cada uno (o cuántas repeticiones), los descansos y las rondas, y Ritmo te guía con una cuenta atrás grande, pitidos y voz.

Es una **app web instalable (PWA)**: se abre en el navegador, se puede añadir a la pantalla de inicio del móvil y funciona sin conexión. No necesita compilación ni dependencias.

## Funciones

- **Ejercicios por tiempo o por repeticiones.** En los de repeticiones el reloj espera a que pulses «Hecho».
- **Descansos** después de cada ejercicio y entre rondas, preparación inicial y número de rondas.
- **Rutinas de ejemplo:** Circuito HIIT, Tabata, EMOM 10, Fuerza 5×5 y Mixto.
- **Mis rutinas:** guarda y carga tus sesiones.
- **Durante el entreno:** color según la fase, pitidos en los últimos 3 segundos, aviso por voz del siguiente ejercicio, pantalla siempre encendida y atajos de teclado (espacio y flechas).
- **Sincronización** opcional entre dispositivos con tu cuenta, también sin conexión.
- **Historial:** cada sesión, completa o no, con detalle por ejercicio, resumen semanal, racha de días y gráfica de los últimos 14 días.

## Probarla en local

El service worker necesita servirse por `http://`, no abriendo el archivo directamente:

```bash
python3 -m http.server 8000
```

Después abre http://localhost:8000.

## Publicarla con GitHub Pages

1. En el repositorio: **Settings → Pages**.
2. En *Source* elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
3. En un minuto estará en `https://<usuario>.github.io/ritmo/`.

Para instalarla en el móvil, abre esa dirección y usa **Añadir a pantalla de inicio** (Safari en iPhone) o **Instalar app** (Chrome en Android).

Cuando publiques cambios, sube el número de `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.

## Sincronizar entre dispositivos (Supabase)

Sin configurar nada, Ritmo guarda las rutinas y el historial solo en el dispositivo. Para tenerlos en el móvil y en el ordenador a la vez, conéctala a [Supabase](https://supabase.com) (tiene plan gratuito). Son unos 10 minutos:

1. **Crea un proyecto** en supabase.com.
2. **Crea la tabla:** en *SQL Editor*, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa *Run*. Crea la tabla `docs` con reglas para que cada persona solo vea sus propios datos.
3. **Activa el código por email:** en *Authentication → Emails → Magic Link*, añade el código a la plantilla, por ejemplo:
   ```html
   <h2>Tu código para Ritmo</h2>
   <p>Escribe este código en la app: <strong>{{ .Token }}</strong></p>
   <p>O entra con este enlace: <a href="{{ .ConfirmationURL }}">Entrar en Ritmo</a></p>
   ```
   El código es importante: con la app instalada en el móvil, el enlace del email se abre en el navegador y no dentro de la app.
4. **Dirección de la app:** en *Authentication → URL Configuration*, pon en *Site URL* la dirección de GitHub Pages (`https://<usuario>.github.io/ritmo/`) y añádela también en *Redirect URLs*, junto con `http://localhost:8000/` para probar en local.
5. **Conecta la app:** en *Project Settings → API* copia la *Project URL* y la *publishable key* (o la *anon key*) en [`js/config.js`](js/config.js). Esa clave es pública por diseño: lo que protege los datos son las reglas del paso 2.
6. Sube `VERSION` en `sw.js`, haz commit y push.

En la app aparecerá la tarjeta **Tu cuenta**: escribes tu email, recibes un código y entras. Las rutinas y el historial que ya tenías en ese dispositivo se suben a tu cuenta la primera vez.

**Cómo funciona**

- Cada cambio se guarda al momento en el dispositivo y se sube en cuanto hay conexión, así que en el gimnasio sin cobertura también funciona. La tarjeta de cuenta indica si quedan cambios pendientes.
- Los demás dispositivos ven los cambios al momento (en tiempo real) o al volver a abrir la app.
- Al cerrar sesión se borra la copia local de esa cuenta del dispositivo.
- La versión de la página como artifact de claude.ai usa la base de datos de Claude en lugar de Supabase. El mismo código detecta en cuál está.

## Estructura

```
index.html             Página y estructura
css/styles.css         Estilos (tema claro y oscuro)
js/app.js              Lógica: secuencia, motor del cronómetro, editor, historial
js/cloud.js            Sincronización con Supabase (inicio de sesión y cola sin conexión)
js/config.js           Dirección y clave de tu proyecto de Supabase
js/vendor/             Librería de Supabase (supabase-js 2.119.2)
supabase/schema.sql    Tabla y reglas de seguridad de la base de datos
sw.js                  Service worker (modo sin conexión)
manifest.webmanifest   Datos para instalarla como app
icons/                 Iconos de la app
```

## Próximos pasos

- [ ] Publicar en GitHub Pages y probarla instalada en el móvil.
- [ ] Crear el proyecto de Supabase y rellenar `js/config.js`.
- [ ] Empaquetarla con [Capacitor](https://capacitorjs.com/) para Google Play y App Store, con notificaciones y sonido con la pantalla bloqueada.
