# Ritmo

Cronómetro de entrenamiento por intervalos, configurable. Defines tus ejercicios, cuánto dura cada uno (o cuántas repeticiones), los descansos y las rondas, y Ritmo te guía con una cuenta atrás grande, pitidos y voz.

Es una **app web instalable (PWA)**: se abre en el navegador, se puede añadir a la pantalla de inicio del móvil y funciona sin conexión. No necesita compilación ni dependencias.

## Funciones

- **Ejercicios por tiempo o por repeticiones.** En los de repeticiones el reloj espera a que pulses «Hecho».
- **Descansos** después de cada ejercicio y entre rondas, preparación inicial y número de rondas.
- **Diseño:** oscuro por defecto (también claro, según el sistema), tipografía Geist y un dial que dibuja la sesión entera: cada arco es un ejercicio o un descanso.
- **Rutinas de ejemplo:** Circuito HIIT, Tabata, EMOM 10, Fuerza 5×5 y Mixto.
- **Mis rutinas:** guarda y carga tus sesiones.
- **Cronómetro a pantalla completa:** al pulsar Empezar, el dial de la sesión se transforma en el cronómetro con una transición fluida (View Transitions API, con alternativa animada en navegadores sin ella). Anillo de la fase y anillo de la sesión que avanzan de forma continua, color que cambia suavemente según la fase y pantalla final con el resumen.
- **Apariencia:** dos estilos, Clásico y Cristal (degradados suaves, paneles de vidrio, números en matriz de puntos, un orbe que respira con el color de la fase y un botón central luminoso), cada uno en modo claro u oscuro, o automático según el dispositivo. Se elige en Ajustes → Apariencia o con `?skin=glass|classic` y `?mode=light|dark|auto` en la URL.
- **Mini reproductor:** si minimizas el cronómetro, sigue en marcha en una cápsula flotante desde la que puedes pausar o volver.
- **Durante el entreno:** pitidos en los últimos 3 segundos, aviso por voz del siguiente ejercicio, vibración en móviles compatibles, pantalla siempre encendida y atajos de teclado (espacio, flechas, Esc para minimizar y F para pantalla completa). Todo se activa o desactiva en Ajustes.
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
3. En un minuto estará en `https://agusmadev.github.io/Ritmo/` (con R mayúscula, como el repositorio).

Para instalarla en el móvil, abre esa dirección y usa **Añadir a pantalla de inicio** (Safari en iPhone) o **Instalar app** (Chrome en Android).

Cuando publiques cambios, sube el número de `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.

## Sincronizar entre dispositivos (Supabase)

Sin configurar nada, Ritmo guarda las rutinas y el historial solo en el dispositivo. Para tenerlos en el móvil y en el ordenador a la vez, conéctala a [Supabase](https://supabase.com) (tiene plan gratuito). Son unos 10 minutos:

1. **Crea un proyecto** en supabase.com.
2. **Crea la tabla:** en *SQL Editor*, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa *Run*. Crea la tabla `docs` con reglas para que cada persona solo vea sus propios datos.
3. **Email y contraseña:** en *Authentication → Sign In / Providers → Email* deja activado el proveedor Email.
   - Si solo la vas a usar tú, puedes desactivar **Confirm email** para que la cuenta funcione al momento, sin email de confirmación.
   - No hace falta editar ninguna plantilla de email: Ritmo usa las que trae Supabase.
4. **Dirección de la app:** en *Authentication → URL Configuration*, pon en *Site URL* la dirección de GitHub Pages (`https://agusmadev.github.io/Ritmo/`) y añádela también en *Redirect URLs*, junto con `http://localhost:8000/` para probar en local. Es adonde llevan los enlaces de confirmar la cuenta y de recuperar la contraseña.
5. **Conecta la app:** con el botón *Connect* del proyecto (o en *Settings → API Keys* e *Integrations → Data API*) copia la *Project URL* y la *publishable key* (o la *anon key*) en [`js/config.js`](js/config.js). Esa clave es pública por diseño: lo que protege los datos son las reglas del paso 2.
6. Sube `VERSION` en `sw.js`, haz commit y push.

En la app aparecerá la tarjeta **Tu cuenta**: creas la cuenta con tu email y una contraseña, y entras con ellas en cada dispositivo. Si la olvidas, «He olvidado la contraseña» te envía un enlace para poner otra. Las rutinas y el historial que ya tenías en ese dispositivo se suben a tu cuenta la primera vez.

**Cómo funciona**

- **Límite de emails:** con el correo que trae Supabase solo se envían unos pocos emails por hora, y solo a direcciones de los miembros de tu organización de Supabase. Para uso personal basta. Si otras personas van a usar la app, configura un servidor de correo propio en *Authentication → Emails → SMTP Settings* (por ejemplo Resend o Brevo, que tienen plan gratuito).
- Cada cambio se guarda al momento en el dispositivo y se sube en cuanto hay conexión, así que en el gimnasio sin cobertura también funciona. La tarjeta de cuenta indica si quedan cambios pendientes.
- Los demás dispositivos ven los cambios al momento (en tiempo real) o al volver a abrir la app.
- Al cerrar sesión se borra la copia local de esa cuenta del dispositivo.
- La versión de la página como artifact de claude.ai usa la base de datos de Claude en lugar de Supabase. El mismo código detecta en cuál está.

## Estructura

```
index.html             Página y estructura
css/styles.css         Estilos (tema claro y oscuro)
js/app.js              Lógica: secuencia, motor del cronómetro, editor, historial
js/cloud.js            Sincronización con Supabase (cuenta con email y contraseña, cola sin conexión)
js/config.js           Dirección y clave de tu proyecto de Supabase
js/vendor/             Librería de Supabase (supabase-js 2.119.2)
supabase/schema.sql    Tabla y reglas de seguridad de la base de datos
sw.js                  Service worker (modo sin conexión)
manifest.webmanifest   Datos para instalarla como app
icons/                 Iconos de la app
```

## Próximos pasos

- [x] Publicar en GitHub Pages: https://agusmadev.github.io/Ritmo/
- [ ] Probarla instalada en el móvil.
- [x] Crear el proyecto de Supabase y rellenar `js/config.js`.
- [x] Ejecutar `supabase/schema.sql` y configurar la URL de la app en Supabase.
- [ ] Empaquetarla con [Capacitor](https://capacitorjs.com/) para Google Play y App Store, con notificaciones y sonido con la pantalla bloqueada.
